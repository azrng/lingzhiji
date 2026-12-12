// 入定 · 时序快进（time-decouple.md §3）：UI 层纯函数助手——
// 快照派生（meditateSnapshot）、确定性预演（meditatePreview，纯数学不含随机事件明细）、
// 结果轨迹（meditateRunInfo，走引擎 runMeditationBatch 同一管线，与真实落盘确定性一致）。
// 原型阶段的 Fake 与三态演示已随接引擎移除；引擎态恒有效，原型「存档异常」态不再存在。
// T54 修订：入定闭关灵泉阵护田（不缺水）+ 闭关纳灵（每满 3 天聚灵一次），预演随之去掉缺水风险行。
import { dailyRewardClaimed } from './clock'
import { DAY_CUT_HOUR, HERB_BY_ID, MEDITATE_QI_EVERY, MONTH_DAYS, QUOTA_TARGET, passQi } from './constants'
import { commissionGaps, harvestAdvice } from './commissions'
import { dayInMonth, monthOf, quotaProtected, quotaReserve } from './economy'
import { runMeditationBatch, type MeditateRunInfo } from './engine'
import { daysToMaturity, effDays, harvestStatus, waitingPartner } from './farming'
import { quotaReminder } from './quotaAdvice'
import { meditationQi, qiCap } from './progression'
import { createRng } from './rng'
import type { GameState } from './types'

// 生长中/已成熟田块快照（从 GameState.fields 派生）
export interface MeditateField {
  field: number
  herbId: string
  herbName: string
  status: 'growing' | 'mature'
  progress: number // 当前生长天数
  days: number // 生长期（含功法加成）
  dryStreak: number // 已连续缺水天数（喜湿灵草恒 0）
  wet: boolean // 喜湿特质：免疫缺水累计与减产
}

export interface MeditateSnapshot {
  month: number
  monthDay: number
  quotaPending: boolean // 月末（第 30 日）定额未结算：入定的唯一拦截位
  fields: MeditateField[]
}

export function meditateSnapshot(g: GameState): MeditateSnapshot {
  const monthDay = dayInMonth(g.day)
  return {
    month: monthOf(g.day),
    monthDay,
    quotaPending: g.phase === 'quota' || monthDay >= MONTH_DAYS,
    fields: g.fields
      .filter((f) => f.status === 'growing' || f.status === 'mature')
      .map((f): MeditateField => ({
        field: f.id,
        herbId: f.herb!,
        herbName: HERB_BY_ID[f.herb!].name,
        status: f.status as MeditateField['status'],
        progress: f.progress!,
        days: effDays(f.herb!, g.gongfa),
        dryStreak: f.dry ?? 0,
        wet: !!HERB_BY_ID[f.herb!].wet,
      })),
  }
}

// 预演（确定性纯数学，不跑随机事件）：推进至第几日、成熟田（不含事件催熟，实际可能更多）、闭关纳灵。
// 口径与引擎对齐：每满 MEDITATE_QI_EVERY 天聚灵一次，按当前灵气与上限截断后的实际入账数
export interface MeditatePreviewInfo {
  newMonthDay: number
  stoppedAtMonthEnd: boolean
  matured: { field: number; herbName: string }[]
  qiGain: number
}

export function meditatePreview(g: GameState, days: number): MeditatePreviewInfo | null {
  const snap = meditateSnapshot(g)
  if (snap.quotaPending) return null
  if (!Number.isInteger(days) || days < 1 || days > MONTH_DAYS - snap.monthDay) return null
  const newMonthDay = snap.monthDay + days
  const matured: { field: number; herbName: string }[] = []
  for (const f of snap.fields) {
    if (f.status !== 'growing') continue
    if (f.days - f.progress <= days) matured.push({ field: f.field, herbName: f.herbName })
  }
  const qiDue = Math.floor((g.meditationDays + days) / MEDITATE_QI_EVERY) * meditationQi(g)
  const qiGain = Math.min(qiDue, Math.max(0, qiCap(g.realm) - g.resources.qi))
  return { newMonthDay, stoppedAtMonthEnd: newMonthDay >= MONTH_DAYS, matured, qiGain }
}

// 只在本月的准备日之前加速，提前成熟的父本可以继续等待另一株。
export function accelerationBlock(g: GameState) {
  if (g.encounter.pendingChoice) return '请先处理待决机缘'
  if (dayInMonth(g.day) >= MONTH_DAYS - 1) return '已接近月末，请准备后继续'
  if (!g.fields.some(f => f.status === 'mature')) return null
  const { ready, kept, collect } = harvestAdvice(g)
  if (!ready.length) return null
  if (kept.length) {
    const other = collect.length ? `，${collect.join('、')} 号田${g.ap ? '' : '恢复行动力后'}可收获` : ''
    return `${kept.join('、')} 号田已熟，可先补种相邻灵植${other || (g.ap ? '或收获' : '，行动力恢复后也可收获')}`
  }
  return g.ap ? `请先收获 ${ready.join('、')} 号田` : '请先进入次日恢复行动力，再收获成熟灵草'
}

// 顶栏和播种弹窗只推荐能执行的聚灵操作，功课资格与任务堂按同一现实日判断。
export function qiSources(g: GameState, today: number) {
  const quiz = dailyRewardClaimed(g, today) ? `今日功课奖励已领，凌晨 ${DAY_CUT_HOUR} 点刷新` : `任务堂合格 +${passQi(g.gongfa)}（每日一次）`
  const night = g.storyArts.includes('night')
    ? (g.tunaUsedToday || !g.ap || g.phase === 'quota' ? '次日吐纳 +1，' : '吐纳 +1，') : ''
  const blocked = accelerationBlock(g)
  const meditation = blocked ? `加速暂停，${blocked}`
    : `再累计加速 ${MEDITATE_QI_EVERY - g.meditationDays} 天聚灵 +${meditationQi(g)}`
  return `${night}${quiz}。${meditation}`
}

// 短加速保留原有三天跨度。等待收成时跳过单独成熟的父本，按实际日结检查可收获状态。
export function accelerationPlan(g: GameState, mode: 'short' | 'harvest' = 'short') {
  if (accelerationBlock(g)) return null
  const wait = mode === 'harvest' && g.fields.some(f => f.status === 'growing')
  const untilPrep = MONTH_DAYS - 1 - dayInMonth(g.day)
  const span = wait ? untilPrep : Math.min(3, untilPrep)
  const draft = structuredClone(g)
  const stops: string[] = []
  const preview = runMeditationBatch(draft, createRng(draft.rngState), span, (state, step) => {
    if (step.pendingChoice) stops.push('出现待决机缘')
    if (state.alchemy.brewing?.doneDay === state.day) stops.push('丹成可领')
    if (state.pendingTomorrow.infusionDouble && (wait || g.pendingTomorrow.infusionCharm)) stops.push('灌注翻倍')
    if (step.matured.length && (!wait || harvestStatus(state.fields).ready.length)) stops.push('灵草成熟')
    if (wait) {
      if (g.tribulation.status === 'none' && state.tribulation.status === 'pending') stops.push('雷云压顶')
      if (!quotaProtected(state.day - 1) && quotaProtected(state.day)) {
        const { total, usable } = quotaReserve(state)
        if (total < QUOTA_TARGET) stops.push('月末将近，定额未足')
        else if (usable < QUOTA_TARGET) stops.push('月末将近，留花后定额未足')
      }
    }
    return stops.length > 0
  })
  if (!preview) return null
  const days = preview.advancedDays
  const reason = stops.join('、') || (days === untilPrep ? '接近月末' : '已达单次上限')
  const due = Math.floor((g.meditationDays + days) / MEDITATE_QI_EVERY) * meditationQi(g)
  // 以停下当天的田况、种子、灵石和聚灵入账计算，不沿用出发前的缺口。
  const gaps = commissionGaps(draft)
  const { ready, waiting, paired, collect, kept } = harvestAdvice(draft, gaps)
  const keepHints = gaps.flatMap(({ source, hint }) =>
    source?.kind === 'complete' && kept.includes(source.best.partner) && hint ? [hint] : [])
  const waitHints = waiting.map(id => {
    const partner = waitingPartner(draft, id)!
    return `${id} 号田先熟，再等约 ${partner.days} 天，${partner.field} 号田成熟后可相融`
  })
  const next = !ready.length && !waiting.length && draft.fields
    .filter(f => f.status === 'growing')
    .sort((a, b) => daysToMaturity(draft, a) - daysToMaturity(draft, b))[0]
  const nextHint = next ? `${next.id} 号田的${HERB_BY_ID[next.herb!].name}还需约 ${daysToMaturity(draft, next)} 天成熟` : ''
  const remaining = MEDITATE_QI_EVERY - draft.meditationDays
  return {
    days, reason, remaining, monthDay: preview.newMonthDay,
    qiGain: preview.qiGain, capped: due > 0 && !preview.qiGain, overflow: due - preview.qiGain,
    ready, waiting, paired, collect, keepHints, waitHints, nextHint, quotaHint: quotaReminder(draft),
  }
}

// 结果轨迹：在状态副本上跑引擎同一条入定管线（mulberry32 由 rngState 播种，确定性一致）；
// 真实落盘由组件 dispatch MEDITATE 完成，副本仅供出关面板展示逐日摘要
export function meditateRunInfo(g: GameState, days: number): MeditateRunInfo | null {
  const draft = structuredClone(g)
  return runMeditationBatch(draft, createRng(draft.rngState), days)
}
