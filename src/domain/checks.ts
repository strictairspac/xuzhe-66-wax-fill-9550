import type { CheckBatch, Item, Reading } from '../core/types'

// 两个离线量位（两位制作者各自离线读数）。
export const stations = ['甲量位', '乙量位'] as const

// 灌装前来不及全部复量，预置两款待核对的离线复量批次：
// 长牌两次读数差 2 mL，方牌两次读数差 8 mL，均处于待核状态。
export const seedChecks: CheckBatch[] = [
  {
    id: 'CHK-WX01',
    itemId: 'WX01',
    basis: 46,
    readings: [
      { id: 'CHK-WX01-R1', station: stations[0], value: 46, at: '2026-12-06T08:52:00+08:00', status: 'pending' },
      { id: 'CHK-WX01-R2', station: stations[1], value: 48, at: '2026-12-06T08:53:00+08:00', status: 'pending' },
    ],
    status: 'pending',
    effectiveValue: null,
    verifiedAt: null,
  },
  {
    id: 'CHK-WX04',
    itemId: 'WX04',
    basis: 27,
    readings: [
      { id: 'CHK-WX04-R1', station: stations[0], value: 27, at: '2026-12-06T08:55:00+08:00', status: 'pending' },
      { id: 'CHK-WX04-R2', station: stations[1], value: 35, at: '2026-12-06T08:56:00+08:00', status: 'pending' },
    ],
    status: 'pending',
    effectiveValue: null,
    verifiedAt: null,
  },
]

export function batchOf(checks: CheckBatch[], itemId: string) {
  return checks.find(check => check.itemId === itemId)
}

// 同款两次读数的单件偏差（mL）。
export function readingGap(check: CheckBatch): number {
  if (check.readings.length < 2) return 0
  const values = check.readings.map(reading => reading.value)
  return Math.abs(Math.max(...values) - Math.min(...values))
}

// 整锅口径偏差 = 单件偏差 × 本批件数。
export function batchDeviation(check: CheckBatch, item: Item): number {
  return readingGap(check) * Number(item.values.count)
}

// 已核对批次的复量生效容积；未核对返回登记原值。
export function effectiveCapacity(items: Item[], checks: CheckBatch[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const item of items) {
    const check = batchOf(checks, item.id)
    map.set(item.id, check && check.status === 'verified' && check.effectiveValue !== null
      ? check.effectiveValue
      : Number(item.values.capacity))
  }
  return map
}

// 仍生效的容积覆盖（仅已核对批次），供演算快照留痕。
export function capacityOverrides(checks: CheckBatch[]): Record<string, number> {
  const overrides: Record<string, number> = {}
  for (const check of checks) {
    if (check.status === 'verified' && check.effectiveValue !== null) {
      overrides[check.itemId] = check.effectiveValue
    }
  }
  return overrides
}

export type CheckCandidate = {
  check: CheckBatch
  item: Item
  perPieceGap: number
  batchGap: number
}

export type PriorityRecommendation = {
  priority: CheckCandidate
  deferred: CheckCandidate
  reason: string
}

// 灌装前只来得及复量一款：优先消掉整锅备蜡量偏差最大的那款；
// 整锅偏差相同时，再看单件偏差，避免单件差得太远。
export function recommendPriority(items: Item[], checks: CheckBatch[]): PriorityRecommendation | undefined {
  const candidates: CheckCandidate[] = checks
    .filter(check => check.status === 'pending')
    .map(check => {
      const item = items.find(entry => entry.id === check.itemId)
      if (!item) return undefined
      const perPieceGap = readingGap(check)
      return { check, item, perPieceGap, batchGap: perPieceGap * Number(item.values.count) }
    })
    .filter((candidate): candidate is CheckCandidate => candidate !== undefined)

  if (candidates.length < 2) return undefined
  const ranked = [...candidates].sort((a, b) =>
    (b.batchGap - a.batchGap) || (b.perPieceGap - a.perPieceGap))
  const [priority, deferred] = ranked
  return {
    priority,
    deferred,
    reason: `先复量${priority.item.name}：单件偏差 ${priority.perPieceGap} mL 乘 ${priority.item.values.count} 件，整锅备蜡最多偏 ${priority.batchGap} mL，大于${deferred.item.name}的 ${deferred.batchGap} mL。`,
  }
}

// 同一量位重试不重复记数：同 station 覆盖原读数；新量位才追加。
// 仅用于核对前的读数组织，会把批次回到待核、清空旧生效值。
export function upsertReading(check: CheckBatch, station: string, value: number, at: string): CheckBatch {
  const existing = check.readings.find(reading => reading.station === station)
  const reading: Reading = {
    id: existing?.id ?? crypto.randomUUID(),
    station,
    value,
    at,
    status: 'pending',
  }
  const readings = existing
    ? check.readings.map(entry => entry.station === station ? reading : entry)
    : [...check.readings, reading]
  return { ...check, readings, status: 'pending', effectiveValue: null, verifiedAt: null }
}

// 已核对组之后晚到的量位读数：追加为待核，批次状态和已生效复量值保持不动。
export function appendLateReading(check: CheckBatch, station: string, value: number, at: string): CheckBatch {
  if (check.readings.some(reading => reading.station === station)) return check
  const reading: Reading = { id: crypto.randomUUID(), station, value, at, status: 'pending' }
  return { ...check, readings: [...check.readings, reading] }
}
