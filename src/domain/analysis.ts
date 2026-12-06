import type { Finding, Item, Parameters, Result } from '../core/types'

const grams = (value: number) => `${Number(value.toFixed(1))} g`

export function evaluate(items: Item[], p: Parameters): Result {
  const paleDensity = Number(p.paleDensity)
  const amberDensity = Number(p.amberDensity)
  const paleShrink = Number(p.paleShrink) / 100
  const amberShrink = Number(p.amberShrink) / 100
  const spare = Number(p.reserve) / 100
  const paleStock = Number(p.paleStock)
  const amberStock = Number(p.amberStock)
  const accepted = items.filter(item => item.values.status === '确认灌装' || p.scope === '含后补试样')
  const plot: Result['plot'] = { title: '分桶称量与存量', unit: 'g', variant: 'bars', marks: [] }
  if (![paleDensity, amberDensity].every(value => Number.isFinite(value) && value > 0)
    || ![paleShrink, amberShrink].every(value => value >= 0 && value < 1)
    || ![spare, paleStock, amberStock].every(value => Number.isFinite(value) && value >= 0)) {
    return { headline: '请核对配方参数', summary: '密度须为正，体积收缩率须低于 100%，库存和备用率不得为负。', metrics: [], findings: [], plot }
  }

  let pale = 0
  let amber = 0
  let count = 0
  let invalid = 0
  const findings: Finding[] = []
  for (const item of accepted) {
    const capacity = Number(item.values.capacity)
    const quantity = Number(item.values.count)
    const bottom = Number(item.values.bottom) / 100
    if (!(Number.isFinite(capacity) && capacity > 0 && Number.isInteger(quantity) && quantity > 0 && bottom >= 0 && bottom <= 1)) {
      invalid++
      findings.push({ id: item.id, title: item.name, value: '待复尺', detail: '容积和件数须为正，下层占比须在 0–100%。', tone: 'warn' })
      continue
    }
    count += quantity
    const batch = capacity * quantity
    const lower = batch * bottom
    const upper = batch - lower
    const lowerLiquid = lower / (1 - paleShrink)
    const upperLiquid = upper / (1 - amberShrink)
    const lowerMass = lowerLiquid * paleDensity
    const upperMass = upperLiquid * amberDensity
    pale += lowerMass
    amber += upperMass
    findings.push({
      id: item.id, title: item.name, value: `${grams(lowerMass)} / ${grams(upperMass)}`,
      detail: `${quantity} 件，米白和琥珀分别需浇注 ${lowerLiquid.toFixed(1)} 和 ${upperLiquid.toFixed(1)} mL，称量值未含全班备用。`, tone: 'neutral',
    })
  }
  const paleTotal = pale * (1 + spare)
  const amberTotal = amber * (1 + spare)
  const paleGap = Math.max(0, paleTotal - paleStock)
  const amberGap = Math.max(0, amberTotal - amberStock)
  const remaining = (stock: number, required: number) => stock >= required ? `余 ${grams(stock - required)}` : `缺 ${grams(required - stock)}`
  return {
    headline: !count ? '等待有效模具排程' : paleGap > 1e-8 && amberGap > 1e-8 ? '两色库存均不足'
      : amberGap > 1e-8 ? '琥珀蜡库存不足' : paleGap > 1e-8 ? '米白蜡库存不足' : invalid ? '需补测模具容积' : '两色库存够用',
    summary: `本轮 ${count} 件有效模具，两桶在浇注净料之外各增备 ${Number(p.reserve)}%。按颜色分别称量，再确认合计。`,
    metrics: [
      { label: '米白下层称量', value: grams(paleTotal), detail: remaining(paleStock, paleTotal) },
      { label: '琥珀上层称量', value: grams(amberTotal), detail: remaining(amberStock, amberTotal) },
      { label: '总称量', value: grams(paleTotal + amberTotal), detail: `${count} 件，含备用 ${grams((pale + amber) * spare)}` },
    ],
    findings,
    plot: { ...plot, marks: [{ label: '米白下层', value: paleTotal, limit: paleStock }, { label: '琥珀上层', value: amberTotal, limit: amberStock }] },
  }
}
