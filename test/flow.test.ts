import { seedChecks, recommendPriority, readingGap, batchDeviation, appendLateReading, effectiveCapacity, capacityOverrides } from '../src/domain/checks'
import { seedRecords } from '../src/domain/records'
import { createWorkspace } from '../src/core/state'
import type { CheckBatch, State } from '../src/core/types'

function equal(actual: unknown, expected: unknown, message?: string) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) throw new Error((message ?? '断言失败') + `：期望 ${e}，实际 ${a}`)
}
function ok(value: unknown, message?: string) {
  if (!value) throw new Error(message ?? '期望为真')
}
const assert = {
  equal, ok, deepEqual: equal,
  notEqual: (a: unknown, b: unknown, m?: string) => { if (JSON.stringify(a) === JSON.stringify(b)) throw new Error(m ?? '期望不相等') },
}

// ---- 浏览器 API 桩 ----
const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (key: string) => store.has(key) ? store.get(key)! : null,
  setItem: (key: string, value: string) => { store.set(key, value) },
  removeItem: (key: string) => { store.delete(key) },
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size },
} as Storage
let counter = 0
Object.defineProperty(globalThis, 'crypto', { value: { randomUUID: () => 'uuid-' + (++counter) } })

let passed = 0
function check(name: string, fn: () => void) {
  fn()
  passed++
  console.log('  ✓ ' + name)
}

console.log('领域计算：')
const longItem = seedRecords.find(item => item.id === 'WX01')!
const squareItem = seedRecords.find(item => item.id === 'WX04')!
const longCheck = seedChecks.find(check => check.itemId === 'WX01')!
const squareCheck = seedChecks.find(check => check.itemId === 'WX04')!

check('长牌两次读数差 2 mL', () => assert.equal(readingGap(longCheck), 2))
check('方牌两次读数差 8 mL', () => assert.equal(readingGap(squareCheck), 8))
check('长牌整锅偏差 = 2 × 6 = 12 mL', () => assert.equal(batchDeviation(longCheck, longItem), 12))
check('方牌整锅偏差 = 8 × 1 = 8 mL', () => assert.equal(batchDeviation(squareCheck, squareItem), 8))

const reco = recommendPriority(seedRecords, seedChecks)!
check('推荐先复量长牌（整锅偏差最大）', () => assert.equal(reco.priority.item.id, 'WX01'))
check('另一款方牌仍担单件 8 mL / 整锅 8 mL', () => {
  assert.equal(reco.deferred.item.id, 'WX04')
  assert.equal(reco.deferred.perPieceGap, 8)
  assert.equal(reco.deferred.batchGap, 8)
})

console.log('状态工作流：')
const workspace = createWorkspace()
const findBatch = (id: string): CheckBatch => workspace.state().checks.find(check => check.id === id)!

check('初始两批复量都待核', () => {
  assert.equal(workspace.state().checks.length, 2)
  assert.ok(workspace.state().checks.every(check => check.status === 'pending'))
  assert.ok(workspace.state().checks.every(check => check.effectiveValue === null))
})
const batch = findBatch(workspace.state().checks.find(check => check.itemId === 'WX01')!.id)

console.log('读数同步与重试不重复记数：')
assert.equal(workspace.recordReading(batch.id, '甲量位', 47), '')
check('同量位重试覆盖原读数、数量不增加', () => {
  const next = findBatch(batch.id)
  assert.equal(next.readings.length, 2)
  assert.equal(next.readings.find(r => r.station === '甲量位')!.value, 47)
})
assert.equal(workspace.recordReading(batch.id, '乙量位', 49), '')
check('乙量位读数同步后两人读数都保留', () => {
  const next = findBatch(batch.id)
  assert.equal(next.readings.length, 2)
  assert.equal(next.readings.find(r => r.station === '乙量位')!.value, 49)
})

console.log('权限控制：')
workspace.role('reader')
check('访客不能录入读数', () => assert.equal(workspace.recordReading(batch.id, '甲量位', 50), '请切换到录入员后录入读数。'))
workspace.role('operator')
check('录入员不能核对', () => assert.equal(workspace.verify(batch.id, 48), '请切换到复核员后核对。'))

console.log('演算与核对重算：')
const allIds = workspace.state().items.map(item => item.id)
assert.equal(workspace.run({
  paleDensity: 0.9, amberDensity: 0.95, paleShrink: 5, amberShrink: 6,
  reserve: 5, paleStock: 5000, amberStock: 5000, scope: '仅确认灌装',
}, '上午排程', allIds), '')
const runId = workspace.state().runs[0].id
const beforeVerify = workspace.state().runs[0].result.metrics.find(m => m.label === '总称量')!.value

workspace.role('reviewer')
assert.equal(workspace.verify(batch.id, 48), '')
check('核对后批次生效复量值 48，读数全部入组', () => {
  const verified = findBatch(batch.id)
  assert.equal(verified.status, 'verified')
  assert.equal(verified.effectiveValue, 48)
  assert.ok(verified.readings.every(r => r.status === 'verified'))
})
check('生效容积映射：长牌 48，其它仍用登记值', () => {
  const map = effectiveCapacity(workspace.state().items, workspace.state().checks)
  assert.equal(map.get('WX01'), 48)
  assert.equal(map.get('WX04'), 27)
  assert.deepEqual(capacityOverrides(workspace.state().checks), { WX01: 48 })
})
check('待签演算按复量值重算，总称量发生变化', () => {
  const run = workspace.state().runs.find(r => r.id === runId)!
  const after = run.result.metrics.find(m => m.label === '总称量')!.value
  assert.notEqual(after, beforeVerify)
  assert.deepEqual(run.capacityOverrides, { WX01: 48 })
})

console.log('晚到记录仍待核、不动生效值：')
workspace.role('operator')
check('已入核对组的量位晚到改数被拒绝', () => assert.ok(workspace.recordReading(batch.id, '甲量位', 47.5).includes('锁定')))
assert.equal(workspace.startCheck('WX02'), '')
const b2 = workspace.state().checks.find(check => check.itemId === 'WX02')!
assert.equal(workspace.recordReading(b2.id, '甲量位', 30), '')
assert.equal(workspace.recordReading(b2.id, '乙量位', 32), '')
workspace.role('reviewer')
assert.equal(workspace.verify(b2.id, 31), '')
workspace.role('operator')
const late = appendLateReading(findBatch(b2.id), '丙量位', 33, new Date().toISOString())
check('晚到读数标记待核，已生效复量值保留', () => {
  assert.equal(late.status, 'verified')
  assert.equal(late.effectiveValue, 31)
  assert.equal(late.readings.find(r => r.station === '丙量位')!.status, 'pending')
})

console.log('已签凭证保留原数：')
workspace.role('reviewer')
assert.equal(workspace.sign(runId, '复核通过，按 48 mL 复量值交接。'), '')
check('签发后快照带 signed 标记', () => assert.equal(workspace.state().runs.find(r => r.id === runId)!.signed, true))
const signedSnapshot = JSON.stringify(workspace.state().runs.find(r => r.id === runId)!.result)
const squareBatch = workspace.state().checks.find(check => check.itemId === 'WX04')!
assert.equal(workspace.verify(squareBatch.id, 30), '')
check('后续复量不改变已签发凭证的原数', () => {
  const still = JSON.stringify(workspace.state().runs.find(r => r.id === runId)!.result)
  assert.equal(still, signedSnapshot)
  assert.ok(workspace.state().handoffs.some(h => h.runId === runId))
})

console.log('存储迁移：旧状态自动补复量批次')
store.clear()
store.set('xuzhe-66-wax-fill:workspace:v1', JSON.stringify({ items: seedRecords, runs: [], handoffs: [], role: 'operator' }))
const migrated = createWorkspace()
check('旧版本状态载入后 checks 补入 2 条待核样例', () => assert.equal(migrated.state().checks.length, 2))

console.log(`\n全部 ${passed} 项断言通过 ✅`)
