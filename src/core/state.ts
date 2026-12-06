import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import { capacityOverrides, effectiveCapacity, upsertReading, appendLateReading, seedChecks } from '../domain/checks'
import type { CheckBatch, Item, Parameters, Role, Snapshot, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? {
    items: structuredClone(seedRecords), runs: [], handoffs: [], checks: structuredClone(seedChecks), role: 'operator',
  }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  // 按当前复量生效容积重算某份演算（已签发的凭证不会走到这里）。
  function recalculate(state: State, run: Snapshot): Snapshot {
    const selected = state.items.filter(item => run.inputs.some(label => label.endsWith(' · ' + item.id)))
    const capacities = effectiveCapacity(state.items, state.checks)
    const adjusted = selected.map(item => ({
      ...item,
      values: { ...item.values, capacity: capacities.get(item.id) ?? Number(item.values.capacity) },
    }))
    return {
      ...run,
      result: evaluate(adjusted, run.parameters),
      capacityOverrides: capacityOverrides(state.checks),
    }
  }

  // 复量值变化后，待签（未签发）演算按新复量值重算；签过的凭证保留原数。
  function refreshUnsignedRuns(state: State): Snapshot[] {
    return state.runs.map(run => state.handoffs.some(handoff => handoff.runId === run.id) || run.signed
      ? run
      : recalculate(state, run))
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({
        ...current,
        items: current.items.filter(item => item.id !== id),
        checks: current.checks.filter(check => check.itemId !== id),
      })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const capacities = effectiveCapacity(current.items, current.checks)
        const adjusted = items.map(item => ({
          ...item,
          values: { ...item.values, capacity: capacities.get(item.id) ?? Number(item.values.capacity) },
        }))
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(adjusted, parameters),
          capacityOverrides: capacityOverrides(current.checks),
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      const runs = current.runs.map(run => run.id === runId ? { ...run, signed: true } : run)
      return commit({ ...current, runs, handoffs })
    },
    startCheck(itemId: string) {
      if (current.role !== 'operator') return '请切换到录入员后发起复量。'
      const item = current.items.find(entry => entry.id === itemId)
      if (!item) return '这条模具记录已经不存在。'
      if (current.checks.some(check => check.itemId === itemId)) return '这款模具已有复量批次。'
      const batch: CheckBatch = {
        id: crypto.randomUUID(), itemId, basis: Number(item.values.capacity),
        readings: [], status: 'pending', effectiveValue: null, verifiedAt: null,
      }
      return commit({ ...current, checks: [...current.checks, batch] })
    },
    // 离线量位录入/同步读数：同量位重试只覆盖、不重复记数；
    // 已核对组之后晚到的量位读数追加为待核，不动已生效的复量值。
    recordReading(batchId: string, station: string, value: number) {
      if (current.role !== 'operator') return '请切换到录入员后录入读数。'
      if (!Number.isFinite(value) || value <= 0) return '请填写有效的复量容积。'
      const batch = current.checks.find(entry => entry.id === batchId)
      if (!batch) return '这批复量记录已经不存在。'
      const locked = batch.readings.some(reading => reading.station === station && reading.status === 'verified')
      if (locked) return '该量位已随核对组锁定，晚到改数请由复核员重新核对整组。'
      // 已核对批次上出现新量位读数，属于晚到记录：追加待核，不动生效值。
      const next = batch.status === 'verified'
        ? appendLateReading(batch, station, value, new Date().toISOString())
        : upsertReading(batch, station, value, new Date().toISOString())
      return commit({ ...current, checks: current.checks.map(entry => entry.id === batchId ? next : entry) })
    },
    // 复核员核对当时这组读数，复量值替换该组对应的登记容积。
    verify(batchId: string, confirmedValue: number) {
      if (current.role !== 'reviewer') return '请切换到复核员后核对。'
      if (!Number.isFinite(confirmedValue) || confirmedValue <= 0) return '请确认有效的复量容积。'
      const batch = current.checks.find(entry => entry.id === batchId)
      if (!batch) return '这批复量记录已经不存在。'
      if (!batch.readings.some(reading => reading.status === 'pending')) return '没有待核读数，整组已核对。'
      const verified: CheckBatch = {
        ...batch,
        readings: batch.readings.map(reading => ({ ...reading, status: 'verified' as const })),
        status: 'verified',
        effectiveValue: Number(confirmedValue.toFixed(1)),
        verifiedAt: new Date().toISOString(),
      }
      const next: State = {
        ...current,
        checks: current.checks.map(entry => entry.id === batchId ? verified : entry),
      }
      next.runs = refreshUnsignedRuns(next)
      return commit(next)
    },
  }
}

export const workspace = createWorkspace()
