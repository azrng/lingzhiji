import { CHARMS, HERB_BY_ID, MONTH_DAYS } from './constants'
import { dayInMonth } from './economy'
import { applyGrowth, daysToMaturity, droughtForecast, harvestStatus, irrigationDays } from './farming'
import { quotaHarvest } from './quotaAdvice'
import type { GameState } from './types'

// 仅说明已有灵植的需要，仍允许先浇灌再播种。
export function wateringAdvice(g: GameState) {
  const growing = g.fields.filter(f => f.status === 'growing')
  const exposed = growing.filter(f => !HERB_BY_ID[f.herb!].wet && !f.halved)
  const risks = exposed.flatMap(field => {
    const risk = droughtForecast(g, field)
    return risk && !risk.dueTonight ? [{ id: field.id, loss: risk.loss }] : []
  })
  let note = ''
  if (!g.wateredToday && growing.length) {
    if (!exposed.length) {
      note = growing.every(f => HERB_BY_ID[f.herb!].wet)
        ? '田中灵植都喜湿，今天可不浇灌' : '现有灵植不会再因缺水减产'
    } else if (risks.length) {
      const loss = risks.reduce((sum, risk) => sum + risk.loss, 0)
      note = `${risks.map(r => r.id).join('、')} 号田今晚再缺水，预计少收 ${loss} 株`
    } else if (exposed.every(f => daysToMaturity(g, f) === 1)) {
      note = '需水的灵植预计今晚成熟，成熟后免缺水减产'
    }
  }
  return { risks, note }
}

// 灌注只推进生长，不日结、不抽事件。预演只复制田块，不触碰存档。
export function irrigationPreview(g: GameState) {
  const days = irrigationDays(g)
  const fields = g.fields.map(f => ({ ...f }))
  const mature = applyGrowth({ fields, gongfa: g.gongfa }, days)
  const { paired, waiting } = harvestStatus(fields)
  const pairs = paired.filter(id => mature.includes(id))
  const early = waiting.filter(id => mature.includes(id))
  let hint = ''
  if (mature.length) {
    const pair = pairs.length === mature.length ? '，收获时可相融'
      : pairs.length ? `，${pairs.join('、')} 号田可相融` : ''
    const wait = early.length === mature.length ? '，等邻株成熟再收可相融'
      : early.length ? `，${early.join('、')} 号田需等邻株` : ''
    hint = `灌注一次可催熟 ${mature.join('、')} 号田${pair}${wait}`
  }
  return { days, mature, hint }
}

// 月末收获前多花一点行动力，就可能来不及补足定额。仅按已算出的方案提醒，不替玩家收田。
function quotaAp(g: GameState) {
  if (!g.ap || dayInMonth(g.day) !== MONTH_DAYS) return 0
  const plan = quotaHarvest(g)
  if (!plan || 'earlyField' in plan) return 0
  return plan.steps?.length ?? 1
}

export function fieldCare(g: GameState, canAccelerate: boolean) {
  const { risks, note } = wateringAdvice(g)
  const reserved = quotaAp(g)
  const irrigation = g.resources.qi > 0 && g.fields.some(f => f.status === 'growing') ? irrigationPreview(g) : null
  const reserve = reserved ? `月末收获补定额，请留 ${reserved} 点行动力` : ''
  // 一次灌注就能保住这些田时，下方已有催熟预览，避免再引导玩家花行动力。
  const risk = risks.length > 0
  let water = reserved && !risk ? '' : note
  if (risk && !risks.every(r => irrigation?.mature.includes(r.id))) {
    if (g.ap > reserved) water += '。可浇灌'
    else if (canAccelerate) water += '。加速期间免缺水'
    else if (g.resources.stones >= CHARMS.moisten.price) water += `。坊市润土符可护田（${CHARMS.moisten.price} 灵石）`
  }
  return { reserve, risk, water, irrigation }
}
