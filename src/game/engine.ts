// 引擎（core-loop.md）：初始状态、动作分发与日结算五步管线。
// dispatch 克隆状态后交各模块就地修改，永不抛异常，失败返回 reason（architecture.md §5）。
import { ENCOUNTERS, ENCOUNTER_COOLDOWN, ENCOUNTER_P, EVENTS, EVENT_CHANCE, DAILY_AP, GONGFA_COST, HERB_BY_ID, HERBS, INITIAL, LOG_MAX, MARKET_EVENTS, MARKET_EVENT_BY_ID, MEDITATE_QI_EVERY, MONTH_DAYS, QUOTA_TARGET, TOMORROW_HINTS, seasonDefOf, seasonOf, tideOf, topRealmHerb, topRealmSeedHerb, type EncounterDef, type EncounterTier, type EventDef, type EventEffect, type MarketEventDef } from './constants'
import { realDayIndex } from './clock'
import * as alchemy from './alchemy'
import * as commissions from './commissions'
import { convertRate, dayInMonth, monthOf } from './economy'
import * as economy from './economy'
import { encounterOf, encounterOptions, nextBeastPath } from './encounterOptions'
import * as farming from './farming'
import { addLog } from './log'
import { clampResources, gainCultivation, meditationQi, studyStory } from './progression'
import * as quiz from './quiz'
import * as tribulation from './tribulation'
import { createRng, pick, type Rng } from './rng'
import type { EncounterId, GameAction, GameState, HerbId, LogEntry, ReasonCode } from './types'

// 两库学习统计的零值起点（仅引擎内 createInitialState / QUIZ 相关动作使用）
function quizStartStat() {
  return {
    attempts: 0,
    distinctWords: [] as string[],
    firstCorrect: { hit: 0, total: 0 },
    reviewCorrect: { hit: 0, total: 0 },
    sessions: 0,
    wrongQueue: [] as string[],
  }
}

// nowMs 默认 Date.now()：store 传当前时间，测试传固定值；不传的旧测试自动落到今天
export function createInitialState(seed: number, nowMs: number = Date.now()): GameState {
  const s: GameState = {
    day: 1,
    phase: 'day',
    ap: DAILY_AP,
    wateredToday: false,
    tunaUsedToday: false,
    meditationDays: 0,
    pendingTomorrow: {},
    resources: { stones: INITIAL.stones, contribution: 0, qi: INITIAL.qi, insight: 0 },
    cultivation: 0,
    realm: 0,
    gongfa: 1,
    storyArts: [],
    storyReplies: [],
    storyFairs: [],
    letterDew: 0,
    fields: Array.from({ length: INITIAL.fields }, (_, i) => ({ id: i + 1, status: 'empty' as const, fertility: 1 })),
    seeds: { ...INITIAL.seeds },
    inventory: Object.fromEntries(HERBS.map((h) => [h.id, 0])) as GameState['inventory'],
    commissions: commissions.defaultCommissions(), // 灵植堂委托（v6）：首月不出，第 2 月初生成选项
    encounter: { queued: null, cooldowns: {}, seenOnce: [], pendingChoice: null, beastPath: 'unmet' },
    market: { current: null, next: null }, // 市场事件（v8）：首月无事件，第 1 月 15 日预掷第 2 月事件
    codex: Object.fromEntries(HERBS.map((h) => [h.id, { unlocked: false, harvested: 0, mutants: 0 }])) as GameState['codex'], // 图鉴（v9）：开局全未解锁
    alchemy: alchemy.defaultAlchemy(), // 炼丹坊（v10）：开局炉位空闲
    tribulation: tribulation.defaultTribulation(), // 筑基渡劫（v12）：开局未达标
    quizDaily: { done: false, hintsUsedToday: 0, session: null },
    learning: {
      currentLib: 'cet4',
      seenMap: {},
      libs: { cet4: quizStartStat(), cet6: quizStartStat() },
      cards: {}, // FSRS 复习卡（srs-audio.md §3.1，随存档 v4）：未学词不建卡
    },
    // 现实日锚（real-day.md §3.6）：开局 today = 创建当日，连胜全零值（lastCheckinDay -1 = 从未打卡）
    realDay: { today: realDayIndex(nowMs) },
    streak: { count: 0, best: 0, lastCheckinDay: -1, checkins: 0, freezes: 0, milestones: [], history: [] },
    month: { unpaidStreak: 0, ledger: [] },
    milestoneShown: false,
    tutorialDone: false,
    firstJourney: { dismissed: false, harvested: false },
    log: [],
    rngState: seed >>> 0,
  }
  // 开局提示本月灵潮（PRD §11.1），后续每月月初在 advanceDay 记录
  addTideLog(s)
  return s
}

// 效果通用执行（core-loop.md §3.4 / encounters.md §3.4）：事件与奇遇共用同一解释器（数据驱动）。
// 即时类立即生效，持续类写入 pendingTomorrow 次日生效；无有效目标时「无事发生」，不顺延不替换。
// 返回结算附注（驱虫护邻、仓库空等空转说明），由调用方拼进日志 text
function applyEffect(s: GameState, eff: EventEffect, rng: Rng, protectXiaoguang = false): string {
  switch (eff.kind) {
    case 'yield': {
      const growing = s.fields.filter((f) => f.status === 'growing')
      const t = eff.fieldId !== undefined ? s.fields.find(f => f.id === eff.fieldId)
        : growing.length ? pick(rng, growing) : null
      if (!t) return '田里没有生长中的灵草'
      // 驱虫护邻（farming-depth.md §3.3）：负向产量事件的目标田相邻有驱虫灵草 → 产量无损，日志附注
      const ward = eff.delta < 0 && farming.insectWard(s.fields, t.id)
      if (ward) return `${HERB_BY_ID[ward].name}灵气所护，产量无损`
      const before = t.curYield!
      t.curYield = Math.max(0, before + eff.delta)
      if (eff.fieldId !== undefined) return ''
      return `${t.id} 号田 · ${HERB_BY_ID[t.herb!].name}，基础产量 ${before} → ${t.curYield} 株`
    }
    case 'growth': {
      // 全部生长中田进度增减（灵雨 +1 与日终管线 +1 合计 +2；阵法波动 −1）；
      // 生长中田 progress 恒小于生长期，成熟停驻检查只对 +delta 生效，对 −delta 是空操作；
      // 无生长中田时进度不变，日志附注说明（同 yield，避免「全田 +2」空转失真）
      if (!s.fields.some((f) => f.status === 'growing')) return '田里没有生长中的灵草'
      let protectedField = false
      for (const f of s.fields) {
        if (f.status !== 'growing') continue
        if (protectXiaoguang && f.herb === 'xiaoguang') { protectedField = true; continue }
        f.progress = Math.max(0, f.progress! + eff.delta)
        if (f.progress! >= farming.effDays(f.herb!, s.gongfa)) {
          f.progress = farming.effDays(f.herb!, s.gongfa)
          f.status = 'mature'
        }
      }
      return protectedField ? '宵光花免受阵法波动，其他生长中的灵植进度 −1' : ''
    }
    case 'resource':
      if (eff.resource === 'qi') {
        const overflow = farming.gainQi(s, eff.amount)
        if (overflow) return `灵气 +${eff.amount - overflow}（上限溢出 ${overflow}）`
      } else if (eff.resource === 'stones' && eff.amount < 0) {
        // 批量加速只在最后经过动作出口，失窃必须当场止于现有灵石，不能抵扣后续收入。
        const loss = Math.min(s.resources.stones, -eff.amount)
        s.resources.stones -= loss
        return loss ? `灵石 −${loss}` : '身无灵石，未受损失'
      } else {
        s.resources[eff.resource] += eff.amount
      }
      return ''
    case 'cultivation':
      gainCultivation(s, eff.amount)
      return ''
    case 'inventory': {
      // 仓库随机灵草增减：减只在有库存时选目标（无事发生）；增从**当前境界可种灵草**随机
      // （T62 趣味走查 P0-b：高阶现货白送会绕过种植阶梯抄近道——奇遇只送你种得下的草，
      //   稀有草仍要亲手种；走入账收口置图鉴解锁）
      const owned = Object.entries(s.inventory).filter(([, n]) => n > 0)
      const inRealm = HERBS.filter((h) => !h.hybrid && h.realm <= s.realm).map((h) => [h.id, s.inventory[h.id]] as [string, number])
      let pool: [string, number][] = eff.delta < 0 ? owned : inRealm
      if (eff.delta < 0 && owned.length && economy.quotaProtected(s.day)) {
        // 按整株折算，避免散修用一株低阶草换走支撑全部定额的高阶草。
        const surplus = economy.quotaConverted(s.inventory) - QUOTA_TARGET
        pool = owned.filter(([id]) => convertRate(HERB_BY_ID[id as HerbId]) * -eff.delta <= surplus)
        if (!pool.length) return '宗门护仓，定额所需的灵草已留存'
      }
      const t = pool.length ? pick(rng, pool) : null
      if (!t) return eff.delta < 0 ? '仓库空空如也' : '田里没有你种得下的灵草'
      if (eff.delta > 0) farming.gainHerb(s, t[0] as HerbId, eff.delta)
      else s.inventory[t[0] as keyof typeof s.inventory] += eff.delta
      return ''
    }
    case 'infusionDouble':
      s.pendingTomorrow.infusionDouble = true
      return ''
    case 'seed': {
      // topRealm 在结算期解析：境界内最高档（同境界取表中靠后者=更进阶），跨境界/扩容存档安全
      const herb = eff.herb === 'topRealm' ? topRealmSeedHerb(s.realm) : HERB_BY_ID[eff.herb]
      s.seeds[herb.id] += eff.amount
      return ''
    }
    case 'fertility': {
      const field = s.fields.find(f => f.id === eff.fieldId && f.status === 'empty')
      if (!field || field.fertility >= 2) return '没有可养护的空田'
      field.fertility += 1
      return ''
    }
    case 'mutation': {
      const t = s.fields.find(f => f.id === eff.fieldId)
      if (!t) return '田里没有可异变的灵草'
      t.mutationGuaranteed = true
      return ''
    }
    case 'bundle': {
      // 组合效果顺序结算；子段无目标即中止后续（encounters.md §5：仓库空则散修易货整体不成）
      for (const sub of eff.effects) {
        const note = applyEffect(s, sub, rng)
        if (note) return note
      }
      return ''
    }
  }
}

// 随机事件结算（core-loop.md §3.4）：按 EventDef.effect 通用执行（数据驱动，新增事件只加表项）
export function applyEvent(s: GameState, ev: EventDef, rng: Rng): string {
  const note = applyEffect(s, ev.effect, rng, ev.id === 'formation')
  const text = note || ev.desc
  addLog(s, { kind: 'event', evPos: ev.pos, evSheet: ev.sheet, icon: ev.icon, title: `事件 · ${ev.name}`, text, neg: ev.negative })
  return text
}

// ---- 奇遇（encounters.md §3.1/§3.2，随存档 v7）：预掷入队 + 次日兑现，预告=必然 ----

const ENCOUNTER_ICON: Record<EncounterTier, string> = { common: '✨', special: '🌟', legendary: '☄️' }

// 挂起、预告和重开卡片都不推进故事，只有实际兑现才推进一次。
function finishEncounter(s: GameState, def: EncounterDef, option: 0 | 1) {
  if (def.tier !== 'common') s.encounter.cooldowns[def.id] = s.day + ENCOUNTER_COOLDOWN
  if (def.tier === 'legendary' && !s.encounter.seenOnce.includes(def.id)) s.encounter.seenOnce.push(def.id)
  if (def.id === 'youngBeast') s.encounter.beastPath = nextBeastPath(s.encounter.beastPath, option)
}

// 奇遇兑现：效果走与事件共用的解释器；特殊/传说档兑现时置冷却（game 日），传说档留痕全存档限一次
export function applyEncounter(s: GameState, encounter: EncounterDef, rng: Rng): string {
  const def = encounter.id === 'youngBeast' ? encounterOf(s, encounter.id) : encounter
  // 过日自动结算时，幼兽和灵田相关奇遇与抉择卡第一项共用目标和收益。
  const option = def.id === 'youngBeast' || def.id === 'fieldMutation' || def.id === 'ancientSpring' ? encounterOptions(s, def.id)?.[0] : undefined
  const note = applyEffect(s, option?.effect ?? def.effect, rng)
  finishEncounter(s, def, 0)
  const result = note || option?.text || def.desc
  const text = def.id === 'youngBeast' ? `${def.hint} ${option?.label}，${result}` : result
  addLog(s, { kind: 'event', icon: ENCOUNTER_ICON[def.tier], title: `奇遇 · ${def.name}`, text })
  return text
}

// 挂起机缘在选择时结算并置冷却与限次，预览和入账使用相同田况。
export function chooseEncounter(s: GameState, option: 0 | 1, rng: Rng): ReasonCode | null {
  const id = s.encounter.pendingChoice
  if (!id) return 'INVALID_TARGET'
  const pair = encounterOptions(s, id)
  const opt = pair?.[option]
  if (!opt) return 'INVALID_TARGET'
  const def = encounterOf(s, id)
  s.encounter.pendingChoice = null
  const note = applyEffect(s, opt.effect, rng)
  finishEncounter(s, def, option)
  const reward = note ? `${opt.text}（${note}）` : opt.text
  addLog(s, { kind: 'event', icon: ENCOUNTER_ICON[def.tier], title: `机缘了结 · ${opt.label}`, text: id === 'youngBeast' ? `${def.name} · ${reward}` : reward })
  return null
}

// 掷明日奇遇：档位阈值顺序判定（<0.10 普通 / <0.14 特殊 / <0.15 传说）；档内排除已用传说与冷却中条目，
// 池空无事发生（不降级不顺延）。奇遇不受月度灵潮调制（灵潮管日常物候，机缘超脱其外）
export function rollEncounter(s: GameState, rng: Rng): EncounterDef | null {
  const roll = rng.next()
  const { common, special, legendary } = ENCOUNTER_P
  const tier = roll < common ? 'common' : roll < common + special ? 'special' : roll < common + special + legendary ? 'legendary' : null
  if (!tier) return null
  const pool = ENCOUNTERS.filter((e) => e.tier === tier && e.id !== s.encounter.pendingChoice && !s.encounter.seenOnce.includes(e.id) && (s.encounter.cooldowns[e.id] ?? 0) <= s.day)
  return pool.length ? encounterOf(s, pick(rng, pool).id) : null
}

// 月初灵潮日志（PRD §11.1）：第 1/31/61… 天开始时提示本月灵潮，附当季农谚（farming-depth.md §3.4）
function addTideLog(s: GameState): void {
  const tide = tideOf(monthOf(s.day))
  const season = seasonDefOf(monthOf(s.day))
  addLog(s, { kind: 'settle', evPos: [4, 0], evSheet: 'event-icons-sheet-extra.webp', icon: '🌗', title: `灵潮 · ${tide.name}`, text: `${tide.desc}。${season.name} · 农谚：${season.proverb}` })
}

// 按当月灵潮调制后的权重抽取事件（core-loop.md §3.4）：基础权重 × 灵潮系数后走轮盘
export function drawEvent(rng: Rng, month: number): EventDef {
  const tide = tideOf(month)
  const weighted = EVENTS.map((e) => ({ e, w: e.weight * (tide.weightMult[e.id] ?? 1) }))
  const total = weighted.reduce((a, x) => a + x.w, 0)
  let roll = rng.next() * total
  return (weighted.find((x) => (roll -= x.w) <= 0) ?? weighted[weighted.length - 1]).e
}

// 日结算轨迹（入定批量结算收集逐日事件/奇遇与预告；手动 END_DAY 不传 trace，零开销）
interface EndDayTrace {
  event?: EventDef // 当日随机事件（1 步）
  encounter?: EncounterDef // 当日兑现的奇遇（1b 步）
  encounterPending?: boolean // 该奇遇被挂起为待决机缘（1b 步，encounter-choices.md §3.2）
  queuedEncounter?: EncounterDef // 日终掷定的明日奇遇（6 步；特殊/传说伏笔随 hint 展示）
  hint?: string // 明日预告文案
}

// 日结算（core-loop.md §3.3）：事件 → 奇遇兑现 → 生长 → 缺水 → 月末 → 推进 → 预告，顺序固定。
// 不再要求当日任务堂完成（T49 时间解耦：经营节奏与背词解绑，测验奖励锚现实日）。
// dryExempt：入定管线传 true——闭关灵泉阵护田，缺水步整体跳过（T54，见 farming.applyDrought）。
// fromMeditation：入定批量管线传 true——特殊/传说奇遇挂起为待决机缘而非自动结算（挂起上限 1，
// 已占位或普通档照常自动；手动 END_DAY 不挂，不把日常变任务，encounter-choices.md §3.2）
function endDay(s: GameState, rng: Rng, trace?: EndDayTrace, dryExempt = false, fromMeditation = false): ReasonCode | null {
  // 当日效果到此结束；本次事件产生的效果需要保留到下一日。
  s.pendingTomorrow = s.pendingTomorrow.infusionCharm ? { infusionDouble: true } : {}
  // 1. 随机事件：30% 触发 1 个，按当月灵潮调制后的权重抽取（core-loop.md §3.4）
  if (rng.next() < EVENT_CHANCE) {
    const ev = drawEvent(rng, monthOf(s.day))
    const desc = applyEvent(s, ev, rng)
    if (trace) trace.event = { ...ev, desc }
  }
  // 1b. 兑现昨日入队的奇遇（encounters.md §3.1）：与日常事件相互独立、可同日并存；
  //     已入队者在月末（第 4 步提前返回）前照常兑现。冷却与限次在结算时置位——
  //     挂起路径在选择时置位（chooseEncounter），兑现即领路径在此处置位（applyEncounter）
  if (s.encounter.queued) {
    const def = encounterOf(s, s.encounter.queued)
    s.encounter.queued = null
    if (fromMeditation && def.tier !== 'common' && !s.encounter.pendingChoice) {
      // 挂起为待决机缘：不结算不置冷却，出关后二选一；第二个特殊档因占位照常走自动结算
      s.encounter.pendingChoice = def.id
      addLog(s, { kind: 'event', icon: ENCOUNTER_ICON[def.tier], title: `机缘待决 · ${def.name}`, text: `${def.hint ?? def.desc}（出关后抉择）` })
      if (trace) {
        trace.encounter = { ...def, desc: def.hint ?? '等待抉择' }
        trace.encounterPending = true
      }
    } else {
      const desc = applyEncounter(s, def, rng)
      if (trace) trace.encounter = { ...def, desc }
    }
  }
  // 2. 全田自然生长 +1（灵雨已在事件步 +1，合计 +2）
  farming.applyGrowth(s)
  // 3. 缺水结算（入定闭关豁免）
  farming.applyDrought(s, dryExempt)
  // 4. 月末判定：第 30 天进入定额结算交互，玩家完成缴纳/放弃后推进
  if (economy.dayInMonth(s.day) === 30) {
    s.phase = 'quota'
    addLog(s, { kind: 'settle', icon: '🧾', title: '月末已至', text: '执事前来核对定额' })
    return null
  }
  // 5. 推进到下一天（月初顺带刷新委托选项）
  advanceDay(s, rng)
  // 6. 明日预告（time-decouple.md §3.6）：先掷明日奇遇入队（encounters.md §3.2）——预掷是
  //    「预告必兑现」的唯一自然解；特殊/传说出固定伏笔文案，普通/无走氛围池。kind 'action'
  //    不弹 toast，只在日志流可见；月末过渡不出（定额结算接管）
  const enc = rollEncounter(s, rng)
  if (enc) s.encounter.queued = enc.id
  const hint = enc?.hint ?? TOMORROW_HINTS[Math.floor(rng.next() * TOMORROW_HINTS.length)]
  addLog(s, { kind: 'action', icon: '🔮', title: '明日预告', text: hint })
  if (trace) {
    trace.hint = hint
    trace.queuedEncounter = enc ?? undefined
  }
  return null
}

// 市场事件的定向草文案（月初公告用）：点名/全部直接给，动态 target 结算期解析出具体草名
function marketTargetsText(s: GameState, ev: MarketEventDef): string {
  if (ev.target === '*') return '全部灵草'
  if (ev.target === 'topRealm') return topRealmHerb(s.realm).name
  if (ev.target === 'seasonal') {
    const season = seasonOf(monthOf(s.day))
    return HERBS.filter((h) => h.allSeason || h.seasons.includes(season)).map((h) => h.name).join('、')
  }
  return ev.target.map((h) => HERB_BY_ID[h].name).join('、')
}

function advanceDay(s: GameState, rng: Rng): void {
  s.day += 1
  s.phase = 'day'
  farming.resetDaily(s)
  // quizDaily 不随游戏日重置：奖励锚现实日，跨日重置在 clock.syncRealDay（time-decouple.md §3.4）；
  // 进行中的测验会话保留，跨游戏日可续答
  if (dayInMonth(s.day) === 1) {
    // 跨入新月：提示本月灵潮（core-loop.md 步骤 6 / PRD §11.1）+ 市场事件生效公告（T57，首月无事件不出）
    // + 刷新委托选项（第 2 月起，v6；奖励按表价快照定价，不受当月行情影响）
    addTideLog(s)
    const incoming = s.market.next
    if (incoming) {
      s.market.current = incoming
      s.market.next = null
      const ev = MARKET_EVENT_BY_ID[incoming]
      addLog(s, { kind: 'settle', icon: '📣', title: `坊市行情 · ${ev.name}`, text: `${ev.desc}，${marketTargetsText(s, ev)}卖价 ×${ev.mult}（本月有效）` })
    }
    commissions.refreshOnMonthStart(s, rng)
  } else if (dayInMonth(s.day) === 15) {
    // 月中预掷下月市场事件并公告（market-events.md §3.2，T57）：存档留痕，预告=必然；
    // 排除当月事件防连续两月；长生长期草可据此提前种植
    const ev = pick(rng, MARKET_EVENTS.filter((e) => e.id !== s.market.current))
    s.market.next = ev.id
    addLog(s, { kind: 'action', icon: '🧧', title: '坊市风声', text: ev.rumor })
  }
}

// ---- 入定批量结算（time-decouple.md §3.1，T49 时间解耦）----

// 逐日轨迹用于加速预演和出关摘要，停止原因按结构化事件判定。
export interface MeditateDayTrace {
  day: number // 推进后落在的游戏日
  dayOffset: number // 入定第几天（1 起）
  pendingChoice?: EncounterId // 当天出现的待决机缘
  events: { name: string; desc: string; neg?: boolean }[]
  matured: { field: number; herbName: string }[]
}

export interface MeditateRunInfo {
  advancedDays: number
  stoppedAtMonthEnd: boolean // 落在月末（含定额未结算的提前出关）
  newMonthDay: number // 出关后月内日
  perDay: MeditateDayTrace[]
  qiGain: number // 闭关纳灵实际入账灵气（上限截断后）
  tomorrowHint: string // 末日预告；月末出关为空（定额结算接管）
  pendingChoice?: EncounterId // 出关后有挂起机缘待抉择（encounter-choices.md，结果面板提示行）
}

// 入定：逐日调用 endDay（五步管线原样复用，不建第二套结算逻辑），月末自动出关。
// 就地修改传入 state 并折叠批次日志（保留突破与月末条目）；rng 由调用方传入，
// UI 预演/结果面板用状态副本走同一路径保证与真实落盘确定性一致。
// days 非法（非正整数、或当日推进 days 天会越过月末）返回 null 不动状态。
export function runMeditationBatch(
  state: GameState, rng: Rng, days: number,
  shouldStop?: (game: GameState, step: MeditateDayTrace) => boolean,
): MeditateRunInfo | null {
  if (!Number.isInteger(days) || days < 1) return null
  if (economy.dayInMonth(state.day) + days > MONTH_DAYS) return null
  // 本批单独记账。每日预告只留最后一条，长时间等候时不让中间预告挤掉早先的事件。
  const oldLog = state.log
  const before = { ...state.resources, cultivation: state.cultivation }
  state.log = []
  const perDay: MeditateDayTrace[] = []
  let lastHint = ''
  let pendingEncounterId: EncounterId | undefined
  for (let i = 1; i <= days; i++) {
    // 当日田块快照：成熟按状态差分检测，不依赖日志文本
    const beforeFields = state.fields.map((f) => ({ id: f.id, status: f.status }))
    const trace: EndDayTrace = {}
    // dryExempt=true：闭关灵泉阵护田，缺水步整体跳过（T54——原口径推荐流程必减产）；
    // fromMeditation=true：特殊/传说奇遇挂起为待决机缘，出关后弹二选一卡（encounter-choices.md §3.2）
    endDay(state, rng, trace, true, true)
    const entry: MeditateDayTrace = { day: state.day, dayOffset: i, events: [], matured: [] }
    if (trace.event) entry.events.push({ name: trace.event.name, desc: trace.event.desc, neg: trace.event.negative })
    // 奇遇兑现随逐日轨迹进出关摘要（encounters.md §3.1；「昨夜伏笔→今日兑现」叙事连贯）；
    // 挂起的机缘标「机缘待决」——不结算，出关摘要提示玩家抉择
    if (trace.encounter) {
      entry.events.push({ name: trace.encounterPending ? `机缘待决·${trace.encounter.name}` : `奇遇·${trace.encounter.name}`, desc: trace.encounter.desc })
      if (trace.encounterPending) {
        entry.pendingChoice = trace.encounter.id
        pendingEncounterId = trace.encounter.id
      }
    }
    for (const b of beforeFields) {
      const f = state.fields.find((x) => x.id === b.id)!
      if (b.status === 'growing' && f.status === 'mature' && f.herb) {
        entry.matured.push({ field: f.id, herbName: HERB_BY_ID[f.herb].name })
      }
    }
    perDay.push(entry)
    if (trace.hint) {
      lastHint = trace.hint
      if (state.log[0]?.title === '明日预告') state.log.shift()
    }
    if (state.phase === 'quota' || shouldStop?.(state, entry)) break
  }
  // 落在月末（第 30 天早晨）：直接进入定额结算——月末是入定的唯一中断点，
  // 第 30 天的日终管线不补跑（手动路径由玩家当日自行 END_DAY 进入同一交互）
  const stopped = state.phase === 'quota' || economy.dayInMonth(state.day) === MONTH_DAYS
  if (stopped && state.phase !== 'quota') {
    state.phase = 'quota'
    addLog(state, { kind: 'settle', icon: '🧾', title: '月末已至', text: '执事前来核对定额' })
    lastHint = ''
  }
  // 事件、奇遇、突破和行情都影响出关决策，保留详细记录。
  const kept = state.log.filter((l) => l.kind === 'breakthrough' || l.title === '月末已至' || l.title === '坊市风声' || l.title.startsWith('坊市行情') || l.title.startsWith('奇遇 · ') || l.title.startsWith('机缘待决 · ') || l.title.startsWith('事件 · '))
  const events = perDay.reduce((a, d) => a + d.events.length, 0)
  const maturedTotal = perDay.reduce((a, d) => a + d.matured.length, 0)
  const breaks = kept.filter((l) => l.kind === 'breakthrough').length
  // 闭关纳灵（T54）：每满 MEDITATE_QI_EVERY 天聚灵一次，走 gainQi 统一上限截断；
  // 实际入账 = 应得 − 溢出，供摘要与出关面板展示
  // 只计实际走过的加速日。即使灵气已满，也消耗本次完整周期，避免日后重复补领。
  const accumulated = state.meditationDays + perDay.length
  const qiDue = Math.floor(accumulated / MEDITATE_QI_EVERY) * meditationQi(state)
  state.meditationDays = accumulated % MEDITATE_QI_EVERY
  const qiGain = qiDue - farming.gainQi(state, qiDue)
  const changes = [
    ['灵石', state.resources.stones - before.stones],
    ['贡献', state.resources.contribution - before.contribution],
    ['心得', state.resources.insight - before.insight],
    ['修为', state.cultivation - before.cultivation],
    ['灵气', state.resources.qi - before.qi - qiGain],
    ['聚灵', qiGain],
  ] as const
  const gains = changes.filter(([, n]) => n).map(([label, n]) => `${label} ${n > 0 ? '+' : '−'}${Math.abs(n)}`)
  const summary: LogEntry = {
    day: state.day,
    kind: 'settle',
    icon: '🧘',
    title: `入定 ${perDay.length} 天`,
    text: [`事件 ${events} 起`, `成熟 ${maturedTotal} 块田`, ...gains, breaks && `突破 ${breaks} 次`, pendingEncounterId && '机缘待决'].filter(Boolean).join('、'),
  }
  const hintEntry: LogEntry[] = lastHint
    ? [{ day: state.day, kind: 'action', icon: '🔮', title: '明日预告', text: lastHint }]
    : []
  state.log = [summary, ...hintEntry, ...kept, ...oldLog].slice(0, LOG_MAX)
  return {
    advancedDays: perDay.length,
    stoppedAtMonthEnd: stopped,
    newMonthDay: economy.dayInMonth(state.day),
    perDay,
    qiGain,
    tomorrowHint: lastHint,
    ...(pendingEncounterId ? { pendingChoice: pendingEncounterId } : {}),
  }
}

// 功法升级：心得 100 + 贡献消耗；Lv2 生长期缩短后立即检查成熟状态（farming.md）。
function upgradeGongfa(s: GameState): ReasonCode | null {
  if (s.gongfa >= 5) return 'MAX_GONGFA'
  // 贡献表走 GONGFA_COST 常量（ActionPanel 展示同源；T29 审查修正：原字面量与常量重复，调参会分叉）
  const cost = GONGFA_COST[s.gongfa]
  if (s.resources.insight < 100) return 'NO_INSIGHT'
  if (s.resources.contribution < cost) return 'NO_CONTRIBUTION'
  s.resources.insight -= 100
  s.resources.contribution -= cost
  s.gongfa += 1
  // 生长期缩短后，已达到新阈值的作物应立即成熟。
  if (s.gongfa === 2) {
    for (const field of s.fields) {
      if (field.status === 'growing' && field.herb && field.progress !== undefined && field.progress >= farming.effDays(field.herb, s.gongfa)) {
        field.progress = farming.effDays(field.herb, s.gongfa)
        field.status = 'mature'
      }
    }
  }
  addLog(s, { kind: 'action', icon: '📖', title: `功法升至 Lv${s.gongfa}`, text: `心得 −100${cost ? `，贡献 −${cost}` : ''}` })
  return null
}

// 变异式应用：直接在传入的 state 上就地修改（含 rngState 推进），不克隆。
// 供平衡模拟器等高频场景使用；UI 走 dispatch（克隆后调用本函数）。
// 调用方保证传入的是自己持有的可变副本。
export function applyAction(state: GameState, action: GameAction): { ok: boolean; reason?: ReasonCode } {
  const rng = createRng(state.rngState)
  let err: ReasonCode | null

  // 月末定额交互中只允许结算动作（core-loop.md §3.3）；
  // 渡劫例外（DES-LINGZHIJI-TRIBULATION-001 §3.2）：TRIB_* 整族放行——作答/超时/退出不受
  // phase 门控（已开的渡劫月末可答完），开劫的月末拒绝由 tribulation.start 按 INVALID_PHASE 承担
  // 成绩单可能在月末出现；允许关闭它，玩家才能回到大殿完成定额。
  if (state.phase === 'quota' && action.type !== 'QUOTA_RESOLVE' && action.type !== 'MILESTONE_SHOWN' && !action.type.startsWith('TRIB_')) {
    err = 'INVALID_TARGET'
  } else {
    switch (action.type) {
      case 'PLANT':
        err = farming.plant(state, action.fieldId, action.herb)
        break
      case 'WATER':
        err = farming.water(state)
        break
      case 'HARVEST':
        err = farming.harvest(state, action.fieldId, rng)
        if (err === null) state.firstJourney.harvested = true
        break
      case 'IRRIGATE':
        err = farming.irrigate(state)
        break
      case 'TUNA':
        err = farming.tuna(state, rng)
        break
      case 'RECLAIM':
        err = farming.reclaim(state, action.fieldId)
        break
      case 'RECLAIM_LAND':
        err = farming.reclaimLand(state)
        break
      case 'BUY_SEED':
        err = economy.buySeed(state, action.herb)
        break
      case 'BUY_SCROLL':
        err = economy.buyScroll(state)
        break
      case 'BUY_CHARM':
        err = economy.buyCharm(state, action.kind)
        break
      case 'SELL_HERB':
        err = economy.sellHerb(state, action.herb, action.count)
        break
      case 'EMERGENCY_SEED':
        err = economy.emergencySeed(state)
        break
      case 'STUDY_STORY':
        err = studyStory(state, action.art)
        break
      case 'GONGFA_UP':
        err = upgradeGongfa(state)
        break
      case 'QUIZ_BEGIN':
        err = quiz.beginSession(state, rng)
        break
      case 'QUIZ_REVIEW_BEGIN':
        err = quiz.beginReviewSession(state, rng, action.lib)
        break
      case 'QUIZ_LEARNED':
        err = quiz.learned(state)
        break
      case 'QUIZ_ANSWER':
        err = quiz.answer(state, action.choice)
        break
      case 'QUIZ_NEXT':
        err = quiz.next(state)
        break
      case 'QUIZ_CONFIRM':
        err = quiz.confirm(state)
        break
      case 'QUIZ_HINT':
        // 任务堂答题提示（v14）：0 AP，失败零副作用；月末定额交互中被 phase 门控整体拒绝
        err = quiz.useHint(state, rng)
        break
      case 'QUIZ_SET_LIB':
        err = quiz.setLib(state, action.lib)
        break
      case 'END_DAY':
        err = endDay(state, rng)
        break
      case 'MEDITATE':
        // 月末定额交互中的拒绝由上方 phase 门控承担（INVALID_TARGET）；此处只校验跨度
        err = runMeditationBatch(state, rng, action.days) ? null : 'EXCEEDS_MONTH'
        break
      case 'MILESTONE_SHOWN':
        state.milestoneShown = true
        err = null
        break
      case 'TUTORIAL_DONE':
        state.tutorialDone = true
        if (action.skipJourney) state.firstJourney.dismissed = true
        err = null
        break
      case 'JOURNEY_DISMISS':
        state.firstJourney.dismissed = true
        err = null
        break
      case 'DEBUG_CULTIVATE':
        // 调试专用（?debug=1）：走 gainCultivation 统一入口，保持突破/里程碑逻辑一致
        gainCultivation(state, Math.max(0, Math.floor(action.amount)))
        err = null
        break
      case 'QUOTA_RESOLVE': {
        if (state.phase !== 'quota') {
          err = 'INVALID_TARGET'
          break
        }
        err = economy.resolveQuota(state, action.pay, action.plan, rng)
        if (err === null) advanceDay(state, rng)
        break
      }
      case 'COMMISSION_ACCEPT':
        // 灵植堂委托（v6）：三动作均 0 AP；月末定额交互中被 phase 门控整体拒绝
        err = commissions.accept(state, action.offerId)
        break
      case 'COMMISSION_DELIVER':
        err = commissions.deliver(state)
        break
      case 'COMMISSION_ABANDON':
        err = commissions.abandon(state)
        break
      case 'ALCHEMY_BREW':
        // 炼丹坊（v10）：两动作均 0 AP；月末定额交互中被 phase 门控整体拒绝
        err = alchemy.brew(state, action.recipe)
        break
      case 'ALCHEMY_COLLECT':
        err = alchemy.collect(state)
        break
      case 'ENCOUNTER_CHOOSE':
        // 入定挂起抉择（v10）：0 AP；月末定额交互中被 phase 门控整体拒绝（卡延迟到出关后 day 相）
        err = chooseEncounter(state, action.option, rng)
        break
      case 'TRIB_START':
        // 筑基渡劫（v12）：四动作均 0 AP；开劫校验序 状态→会话→阶段→词库规模
        err = tribulation.start(state, rng)
        break
      case 'TRIB_ANSWER':
        err = tribulation.answer(state, action.choice, rng)
        break
      case 'TRIB_TIMEOUT':
        err = tribulation.timeout(state, rng)
        break
      case 'TRIB_LEAVE':
        err = tribulation.leave(state)
        break
    }
  }

  if (err === null) state.rngState = rng.state()
  clampResources(state)
  return { ok: err === null, reason: err ?? undefined }
}

export function dispatch(state: GameState, action: GameAction): { ok: boolean; state: GameState; reason?: ReasonCode } {
  const s: GameState = structuredClone(state)
  const r = applyAction(s, action)
  return { ok: r.ok, state: s, reason: r.reason }
}

export { quotaConverted } from './economy'
