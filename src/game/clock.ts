// 现实时钟（real-day.md §3.1）：现实时间只在本模块与 store 层出现，引擎零时间依赖。
// 所有通知（晨露 / 护道符 / 断签）走 addLog，由现有「日志差量派生 toast」机制呈现，不建新管道。
import { DAY_CUT_HOUR, MORNING_GIFT } from './constants'
import { addLog } from './log'
import type { GameState } from './types'

// 现实日索引：日切凌晨 4 点（3:59 属前一现实日，4:00 起算新一日），整数单调递增。
// 先按当地钟面判断是否已到 4 点，避免夏令时换钟日的日切提前或推迟。
export function realDayIndex(nowMs: number): number {
  const local = new Date(nowMs)
  const date = local.getDate() - (local.getHours() < DAY_CUT_HOUR ? 1 : 0)
  // Date.UTC 按本地年月日合成 UTC 零点，再折算天数：与本地时区偏移解耦
  return Math.floor(Date.UTC(local.getFullYear(), local.getMonth(), date) / 86_400_000)
}

export function currentRealDay(): number {
  return realDayIndex(Date.now())
}

// 画面可能已跨过凌晨四点，存档需等下一次有效操作才会同步。查询奖励时不发晨露、不写档。
export function dailyRewardClaimed(s: GameState, today: number) {
  return s.quizDaily.done && today === s.realDay.today
}

// 索引 → 该现实日对应的本地日历日（取正午，避开日切 4 点与 DST 边界），供日历热力图渲染
export function indexToDate(idx: number): Date {
  const utc = new Date(idx * 86_400_000)
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(), 12, 0, 0, 0)
}

// 上次同步以前的缺口已结算，只有上次同步当天打过卡，才可从新跨过的日期中扣除一天。
export function streakAt(s: GameState, today: number) {
  const { count, freezes, lastCheckinDay } = s.streak
  const missed = count && lastCheckinDay !== -1
    ? Math.max(0, today - s.realDay.today - Number(lastCheckinDay === s.realDay.today))
    : 0
  return missed > freezes ? { missed, count: 0, freezes } : { missed, count, freezes: freezes - missed }
}

// 跨现实日同步（纯函数，测试注入固定 nowMs）：
// - 跨入新现实日：发晨露、重置当日游戏日计数、连胜漏签检查、更新 today
// - today <= 已存档值（含时钟倒流）：完全不动——不发奖、不重置、不报错，防误改不防作弊
export function syncRealDay(state: GameState, nowMs: number): { state: GameState; changed: boolean } {
  const today = realDayIndex(nowMs)
  if (today <= state.realDay.today) return { state, changed: false }
  const s = structuredClone(state)
  // 晨露（real-day.md §3.3）：灵石 +8 / 心得 +5，不碰灵气；新档开局当日不发由「today <= 已存档值」天然保证
  s.resources.stones += MORNING_GIFT.stones
  s.resources.insight += MORNING_GIFT.insight
  addLog(s, {
    kind: 'settle',
    icon: '🌅',
    title: '晨露凝而复聚',
    text: `新的一日，灵田晨露带来 灵石 +${MORNING_GIFT.stones} · 心得 +${MORNING_GIFT.insight}`,
  })
  const { missed, count, freezes } = streakAt(s, today)
  if (missed > 0) {
    s.streak.count = count
    s.streak.freezes = freezes
    if (count > 0) {
      addLog(s, {
        kind: 'settle',
        icon: '🧿',
        title: '护道符护住了道心',
        text: `漏签 ${missed} 天，护道符 −${missed}，道心连胜 ${s.streak.count} 保持`,
      })
    } else {
      // 超出符余量：连胜归零，符保留不清，进度无损
      addLog(s, {
        kind: 'settle',
        neg: true,
        icon: '🕯',
        title: '道心之火熄了',
        text: `连续漏签 ${missed} 天超出护道符，道心连胜归零；修为与进度无损，重新点燃吧`,
      })
    }
  }
  // 跨现实日重置测验奖励锚与提示次数（time-decouple.md §3.4 / quiz-hint.md）：quizDaily.done 语义 =
  // 本现实日已领奖励，不再随游戏日推进重置；进行中的会话保留可续答；提示次数随同清零（次日恢复 3 次）
  s.quizDaily.done = false
  s.quizDaily.hintsUsedToday = 0
  s.realDay.today = today
  return { state: s, changed: true }
}
