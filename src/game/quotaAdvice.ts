import { HERB_BY_ID, MONTH_DAYS, QUOTA_TARGET } from './constants'
import { dayInMonth, quotaProtected, quotaReserve } from './economy'
import { effDays, fieldEstimate, hybridForField, irrigationDays } from './farming'
import type { Field, GameState } from './types'

function daysLeft(g: GameState, field: Field) {
  return field.status === 'mature' ? 0 : effDays(field.herb!, g.gongfa) - field.progress!
}

// 只建议一块田能补足的方案。先扣除还能自然生长的天数，再按今天的效果折算灌注次数。
// 第 30 天手动结算前仍可收获，直接入定至月末则没有这次机会。
export function quotaHarvest(g: GameState) {
  const left = MONTH_DAYS - dayInMonth(g.day)
  if (g.phase !== 'day' || (!left && !g.ap) || quotaReserve(g).usable >= QUOTA_TARGET) return null
  const per = irrigationDays(g)
  const candidates = []
  let earlyField: number | undefined
  for (const field of g.fields) {
    if (!field.herb || (field.status !== 'growing' && field.status !== 'mature')) continue
    const herb = field.herb
    const inventory = { ...g.inventory, [herb]: g.inventory[herb] + fieldEstimate(field, g.gongfa) }
    // 这次收成也可能要先留给花会。相融只赠种，不会把邻田的产量一起入仓。
    if (quotaReserve({ ...g, inventory }).usable < QUOTA_TARGET) continue
    const pair = hybridForField(g.fields, field.id, true) ?? hybridForField(g.fields, field.id)
    const partner = pair && g.fields.find(f => f.id === pair.partnerId)
    const days = Math.max(daysLeft(g, field), partner ? daysLeft(g, partner) : 0)
    const times = Math.ceil(Math.max(0, days - left) / per)
    if (times > g.resources.qi) {
      // 只在最后一天且没有保住相融的方案时说明提前收获的代价。
      if (!left && field.status === 'mature') earlyField ??= field.id
      continue
    }
    const wait = Math.max(g.ap ? 0 : 1, days - times * per)
    candidates.push({ field: field.id, herb, pair: pair?.id, times, wait })
  }
  // 同样能补足时先省灵气，再选早熟、单价低的作物。
  candidates.sort((a, b) => a.times - b.times || a.wait - b.wait || HERB_BY_ID[a.herb].sell - HERB_BY_ID[b.herb].sell)
  if (candidates.length) return candidates[0]
  return earlyField ? { earlyField } : null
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
  const date = plan.wait ? `预计第 ${day + plan.wait} 天` : plan.times ? '即可' : '现在可'
  const pair = plan.pair ? `，同时获得${g.codex[plan.pair].unlocked ? HERB_BY_ID[plan.pair].name + '种子' : '新杂交种'}` : ''
  return shortage + `${boost}${date}收 ${plan.field} 号田的${HERB_BY_ID[plan.herb].name}补足${pair}。`
}
