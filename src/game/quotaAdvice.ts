import { DAILY_AP, FIELD_CAP, HERB_BY_ID, MONTH_DAYS, QUOTA_TARGET } from './constants'
import { availableStock, dayInMonth, quotaProtected, quotaReserve } from './economy'
import { effDays, fieldEstimate, hybridForField, irrigationDays } from './farming'
import type { Field, GameState } from './types'

function daysLeft(g: GameState, field: Field) {
  return field.status === 'mature' ? 0 : effDays(field.herb!, g.gongfa) - field.progress!
}

// 按两株同熟的时间排收获顺序。相融只赠种，邻田也收获才有第二份产量。
function harvestPlots(g: GameState) {
  const plots = []
  for (const field of g.fields) {
    if (!field.herb || (field.status !== 'growing' && field.status !== 'mature')) continue
    const pair = hybridForField(g.fields, field.id, true) ?? hybridForField(g.fields, field.id)
    const partner = pair && g.fields.find(f => f.id === pair.partnerId)
    const days = Math.max(daysLeft(g, field), partner ? daysLeft(g, partner) : 0)
    plots.push({
      field: field.id, herb: field.herb, pair: pair?.id, days,
      yieldCount: fieldEstimate(field, g.gongfa), mature: field.status === 'mature',
    })
  }
  return plots.sort((a, b) => a.days - b.days || a.field - b.field)
}

// 倒排每块田最迟能收的日期。灌注作用于整片灵田，只需满足最紧的一块。
function scheduleHarvest(g: GameState, plots: ReturnType<typeof harvestPlots>, left: number) {
  const per = irrigationDays(g)
  let times = 0
  for (const [i, plot] of plots.entries()) {
    const after = plots.length - 1 - i
    const deadline = left - Math.floor(after / DAILY_AP)
    times = Math.max(times, Math.ceil((plot.days - deadline) / per))
  }
  if (times > g.resources.qi) return null

  // 今天只剩当前行动力，之后每天恢复。先熟的田尽早收，给后面留出行动力。
  let wait = 0
  let ap = g.ap
  const steps = plots.map(plot => {
    const ready = plot.days - times * per
    if (!ap || ready > wait) {
      wait = Math.max(wait + 1, ready)
      ap = DAILY_AP
    }
    ap--
    return { field: plot.field, wait, herb: plot.herb, pair: plot.pair }
  })
  return { times, steps, finish: wait, price: plots.reduce((sum, p) => sum + HERB_BY_ID[p.herb].sell, 0) }
}

export function quotaHarvest(g: GameState) {
  const left = MONTH_DAYS - dayInMonth(g.day)
  if (g.phase !== 'day' || (!left && !g.ap) || quotaReserve(g).usable >= QUOTA_TARGET) return null
  // 正常最多七块田。导入档即使超过上限也不能让组合数无限增长。
  if (g.fields.length > Math.max(...FIELD_CAP)) return null
  const plots = harvestPlots(g)
  const candidates = []
  let earlyField: number | undefined
  for (let mask = 1; mask < 2 ** plots.length; mask++) {
    const group = plots.filter((_, i) => mask & (1 << i))
    if (group.length > g.ap + left * DAILY_AP) continue
    // 同品种的收成先合计再留花，不能对每块田重复扣掉同一份预留。
    const inventory = { ...g.inventory }
    for (const plot of group) inventory[plot.herb] += plot.yieldCount
    if (quotaReserve({ ...g, inventory }).usable < QUOTA_TARGET) continue
    const plan = scheduleHarvest(g, group, left)
    if (plan) candidates.push(plan)
    else if (!left && group.length === 1 && group[0].mature) earlyField ??= group[0].field
  }
  // 优先省灵气，再少用行动力、早收齐，最后沿用低表价优先。
  candidates.sort((a, b) => a.times - b.times || a.steps.length - b.steps.length || a.finish - b.finish || a.price - b.price)
  if (!candidates.length) return earlyField ? { earlyField } : null
  const { times, steps } = candidates[0]
  return steps.length === 1 ? { times, ...steps[0] } : { times, steps }
}

function harvestDates(day: number, steps: { field: number; wait: number }[]) {
  const groups = new Map<number, number[]>()
  for (const { field, wait } of steps) {
    if (!groups.has(wait)) groups.set(wait, [])
    groups.get(wait)!.push(field)
  }
  return [...groups].map(([wait, fields]) =>
    `${wait ? `预计第 ${day + wait} 天` : '今天'}收 ${fields.join('、')} 号田`,
  ).join('，')
}

// 先划出已备齐的交付材料。用当前灵气排收获，不预支回礼，也不重复预留花材。
export function deliveryReminder(g: GameState) {
  return quotaReminder({ ...g, inventory: availableStock(g), commissions: { ...g.commissions, active: null } })
}

export function quotaReminder(g: GameState) {
  if (g.phase !== 'day' || !quotaProtected(g.day)) return ''
  const { total, usable } = quotaReserve(g)
  if (usable >= QUOTA_TARGET) return ''
  const day = dayInMonth(g.day)
  const when = day === MONTH_DAYS ? '今天结算' : `距月末 ${MONTH_DAYS - day} 天`
  const shortage = `${when}，${usable < total ? '留花后' : ''}定额还差 ${QUOTA_TARGET - usable} 当量。`
  const plan = quotaHarvest(g)
  if (!plan) {
    if (total >= QUOTA_TARGET) return shortage + '也可先用花材缴纳，跨月补回。'
    if (day === MONTH_DAYS && !g.ap) return shortage + '今日行动力已用完，无法再收获。'
    return shortage
  }
  if ('earlyField' in plan) return shortage + `提前收 ${plan.earlyField} 号田能补足，但会放弃这次相融。`
  const boost = plan.times ? `先灌注 ${plan.times} 次，` : ''
  if (plan.steps) return shortage + `${boost}${harvestDates(day, plan.steps)}，共需 ${plan.steps.length} 点行动力。`
  const date = plan.wait ? `预计第 ${day + plan.wait} 天` : plan.times ? '即可' : '现在可'
  const pair = plan.pair ? `，同时获得${g.codex[plan.pair].unlocked ? HERB_BY_ID[plan.pair].name + '种子' : '新杂交种'}` : ''
  return shortage + `${boost}${date}收 ${plan.field} 号田的${HERB_BY_ID[plan.herb].name}补足${pair}。`
}
