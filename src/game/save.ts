// 存档（save.md）：版本校验、Base64 导码、损坏恢复。
// 存档读写默认使用 localStorage，测试可传入内存实现。
import { realDayIndex } from './clock'
import { CHOICE_ENCOUNTER_IDS, DAILY_AP, ELIXIR_BY_ID, ENCOUNTERS, FREEZE_CAP, HERB_BY_ID, HERBS, LOG_MAX, MARKET_EVENTS, MEDITATE_QI_EVERY, MUTATION_STORIES, QUIZ_DAILY_HINTS, QUIZ_SIZE, STREAK_HISTORY_MAX, STREAK_MILESTONES } from './constants'
import { monthOf } from './economy'
import { dewCapacity, FAIR_IDS, fairOffers, letterOffer, REPLY_TOTAL } from './storyLetters'
import { storyForStudy } from './progression'
import { isCorrectChoice } from './quiz'
import { SAVE_KEY } from './saveStorage'
import { grade } from './srs'
import { BEAST_PATHS, type EncounterId, type GameState, type HerbId, type ReasonCode } from './types'
import { normalize } from './wordbank'

export { SAVE_KEY } from './saveStorage'
export const SAVE_VERSION = 21

// 奇遇 id 白名单（encounters.md §3.5，v7 校验用）；限次记录只收传说档
const ENCOUNTER_IDS = ENCOUNTERS.map((e) => e.id)
const LEGENDARY_IDS = ENCOUNTERS.filter((e) => e.tier === 'legendary').map((e) => e.id)
// 市场事件 id 白名单（market-events.md §3.2，v8 校验用）
const MARKET_IDS = MARKET_EVENTS.map((e) => e.id)

export interface SaveData {
  version: number
  savedAt: number
  game: GameState // rngState 内嵌于 GameState，不再单独存放
}

// 与 ActionResult 同风格的结果类型，便于测试直接断言 reason
export type LoadResult = { ok: boolean; state?: GameState; savedAt?: number; raw?: string; reason?: ReasonCode }
export type ImportResult = { ok: boolean; state?: GameState; reason?: ReasonCode }
export type PersistResult =
  | { ok: true; savedAt: number; raw: string }
  | { ok: false; reason: 'SAVE_CHANGED' | 'SAVE_FAILED' }

function getStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null // 隐私模式下访问 localStorage 可能抛异常
  }
}

// expected 为调用方确认的原始存档；null 表示确认过无存档，undefined 用于独立写入。
export function persist(state: GameState, storage: Storage | null = getStorage(), expected?: string | null): PersistResult {
  if (!storage) return { ok: false, reason: 'SAVE_FAILED' }
  const savedAt = Date.now()
  const data: SaveData = { version: SAVE_VERSION, savedAt, game: state }
  try {
    const raw = JSON.stringify(data)
    if (expected !== undefined && storage.getItem(SAVE_KEY) !== expected) {
      return { ok: false, reason: 'SAVE_CHANGED' }
    }
    storage.setItem(SAVE_KEY, raw)
    return { ok: true, savedAt, raw }
  } catch {
    return { ok: false, reason: 'SAVE_FAILED' }
  }
}

// 结构校验（契约草案校验规则第 3 条，深化版）：必需字段齐备、枚举合法、数值范围与内部结构逐层校验。
// 导入是唯一外部数据入口，脏值在此全部拦截，不进引擎。
const isInt = (v: unknown) => typeof v === 'number' && Number.isInteger(v)
const nonNegInt = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isStr = (v: unknown) => typeof v === 'string'
const isBool = (v: unknown) => typeof v === 'boolean'
const isHerbId = (v: unknown) => isStr(v) && Object.hasOwn(HERB_BY_ID, v)

function validLogEntry(l: GameState['log'][number]): boolean {
  return typeof l === 'object' && l !== null && nonNegInt(l.day) && isStr(l.title) && isStr(l.text)
}

function validField(f: unknown): boolean {
  if (typeof f !== 'object' || f === null) return false
  const x = f as Record<string, unknown>
  if (!nonNegInt(x.id) || (x.id as number) < 1) return false
  // 地力与茬口（farming-depth.md §3.2，随存档 v3）：所有状态必备地力、茬口可空
  if (!nonNegInt(x.fertility) || (x.fertility as number) > 2) return false
  if (x.lastCrop !== undefined && !isHerbId(x.lastCrop)) return false
  if (x.shadeBoost !== undefined && !isBool(x.shadeBoost)) return false
  if (x.mutationGuaranteed !== undefined && !isBool(x.mutationGuaranteed)) return false
  if (x.mutationGuaranteed && x.status !== 'growing' && x.status !== 'mature') return false
  switch (x.status) {
    case 'empty':
      return true
    case 'growing':
    case 'mature':
      return (
        isHerbId(x.herb) && nonNegInt(x.progress) && nonNegInt(x.curYield) &&
        nonNegInt(x.dry) && isBool(x.halved)
      )
    case 'confiscated':
      return (x.refundSeed === undefined || isHerbId(x.refundSeed))
    default:
      return false
  }
}

function validLibStat(s: unknown): boolean {
  if (typeof s !== 'object' || s === null) return false
  const x = s as Record<string, unknown>
  return (
    nonNegInt(x.attempts) &&
    Array.isArray(x.distinctWords) && x.distinctWords.every(isStr) &&
    typeof x.firstCorrect === 'object' && x.firstCorrect !== null &&
    nonNegInt((x.firstCorrect as Record<string, unknown>).hit) && nonNegInt((x.firstCorrect as Record<string, unknown>).total) &&
    typeof x.reviewCorrect === 'object' && x.reviewCorrect !== null &&
    nonNegInt((x.reviewCorrect as Record<string, unknown>).hit) && nonNegInt((x.reviewCorrect as Record<string, unknown>).total) &&
    nonNegInt(x.sessions) &&
    Array.isArray(x.wrongQueue) && x.wrongQueue.every(isStr)
  )
}

// FSRS 复习卡（srs-audio.md §3.1，随存档 v4）：数值范围与 state 枚举校验
function validCard(c: unknown): boolean {
  if (typeof c !== 'object' || c === null) return false
  const x = c as Record<string, unknown>
  return (
    nonNegInt(x.due) && nonNegInt(x.last) &&
    typeof x.stability === 'number' && Number.isFinite(x.stability) && (x.stability as number) >= 0 &&
    typeof x.difficulty === 'number' && Number.isFinite(x.difficulty) && (x.difficulty as number) >= 0 &&
    isInt(x.state) && (x.state as number) >= 0 && (x.state as number) <= 3 &&
    nonNegInt(x.lapses)
  )
}

// 题型枚举（srs-audio.md §3.4）
const QUESTION_KINDS = ['w2c', 'c2w', 'listen', 'spell']

// 渡劫会话结构（v12，DES-LINGZHIJI-TRIBULATION-001 §3.1）：9 道拼写题（opts 恒空、from 恒 review）、
// 作答 null（未答）/ ''（超时）/ 非空原文、下标 0-8、心灯 1-3（0 即失败，会话随之清空）
function validTribSession(sess: unknown): boolean {
  if (typeof sess !== 'object' || sess === null) return false
  const x = sess as Record<string, unknown>
  const questions = x.questions
  return (
    Array.isArray(questions) && questions.length === 9 &&
    questions.every((q) => typeof q === 'object' && q !== null &&
      isStr((q as Record<string, unknown>).word) && isStr((q as Record<string, unknown>).meaning) &&
      (q as Record<string, unknown>).from === 'review' && (q as Record<string, unknown>).kind === 'spell' &&
      Array.isArray((q as Record<string, unknown>).opts) && ((q as Record<string, unknown>).opts as unknown[]).length === 0) &&
    isInt(x.idx) && (x.idx as number) >= 0 && (x.idx as number) < 9 &&
    Array.isArray(x.answers) && x.answers.length === 9 &&
    x.answers.every((a) => a === null || a === '' || (isStr(a) && a.length > 0)) &&
    isInt(x.hearts) && (x.hearts as number) >= 1 && (x.hearts as number) <= 3
  )
}

// 委托选项（cultivation-commissions.md §3.3，随存档 v6）：id 非空串、合法灵草、数量正整数、奖励四选一且数值合法
function validOffer(o: unknown): boolean {
  if (typeof o !== 'object' || o === null) return false
  const x = o as Record<string, unknown>
  const reward = x.reward
  if (typeof reward !== 'object' || reward === null) return false
  const r = reward as Record<string, unknown>
  const amountOk = nonNegInt(r.amount) && (r.amount as number) >= 1
  return (
    isStr(x.id) && (x.id as string).length > 0 && !/^(letter|fair)-/.test(x.id as string) &&
    isHerbId(x.herb) && nonNegInt(x.count) && (x.count as number) >= 1 &&
    (x.extra === undefined || (typeof x.extra === 'object' && x.extra !== null &&
      isHerbId((x.extra as Record<string, unknown>).herb) && (x.extra as Record<string, unknown>).herb !== x.herb &&
      nonNegInt((x.extra as Record<string, unknown>).count) && ((x.extra as Record<string, unknown>).count as number) >= 1)) &&
    (r.kind === 'stones' || r.kind === 'contribution' || r.kind === 'insight'
      ? amountOk
      : r.kind === 'seed' && isHerbId(r.herb) && amountOk)
  )
}

// 先验证篇目与收信次序，再按接取时的月份还原来信。跨月不用本月的材料覆盖旧单。
function validReplies(g: GameState): boolean {
  const ids = g.storyReplies
  const size = MUTATION_STORIES.length
  if (!Array.isArray(ids) || ids.length > REPLY_TOTAL || (ids.length && g.storyArts.length !== size)) return false
  // 第二个月才开放，跨月交付占用的是接取当月的名额。
  const currentMonth = monthOf(g.day)
  const slots = Math.max(0, currentMonth - (g.commissions.acceptedThisMonth ? 1 : 2))
  const fairs = g.storyFairs
  if (!Array.isArray(fairs) || fairs.length > FAIR_IDS.length || (fairs.length && ids.length !== REPLY_TOTAL)) return false
  if (new Set(fairs).size !== fairs.length || !fairs.every(id => FAIR_IDS.includes(id))) return false
  const completed = ids.length + fairs.length
  if (completed > slots) return false
  if (!nonNegInt(g.letterDew) || g.letterDew > dewCapacity(g) || (!ids.length && g.letterDew > 0)) return false
  if (!ids.every(art => g.storyArts.includes(art))) return false
  if (new Set(ids.slice(0, size)).size + new Set(ids.slice(size)).size !== ids.length) return false
  const active = g.commissions.active
  if (active == null || validOffer(active)) return true
  const reward = active.reward
  if (reward?.kind !== 'qi' && reward?.kind !== 'dew') return false
  const { month, amount } = reward
  if (!Number.isSafeInteger(month) || month < completed + 2 || month > currentMonth) return false
  if ((month === currentMonth) !== g.commissions.acceptedThisMonth) return false
  const original = reward.kind === 'qi' ? letterOffer(g, month)
    : fairOffers(g, month).find(o => o.reward.kind === 'dew' && o.reward.fair === reward.fair)
  if (!original || original.reward.amount !== amount) return false
  if (reward.kind === 'qi' && (original.reward.kind !== 'qi' || original.reward.art !== reward.art)) return false
  return active.id === original.id && active.herb === original.herb && active.count === original.count &&
    active.extra?.herb === original.extra?.herb && active.extra?.count === original.extra?.count
}

function encounterSpent(game: GameState, id: EncounterId): boolean {
  return game.encounter.seenOnce.includes(id) || (game.encounter.cooldowns[id] ?? 0) > game.day
}

export function validate(game: unknown): ReasonCode | null {
  if (typeof game !== 'object' || game === null) return 'BAD_SHAPE'
  const g = game as GameState
  const ok =
    // 白名单与 types.CharacterId 同步维护（T37：漏改=新角色存档被判无效，导入/刷新恢复失败）
    (g.characterId === undefined || g.characterId === 'junior-sister' || g.characterId === 'senior-brother' || g.characterId === 'senior-sister' || g.characterId === 'sweeping-monk' || g.characterId === 'junior-brother' || g.characterId === 'eldest-brother' || g.characterId === 'bookworm' || g.characterId === 'old-herbalist') &&
    nonNegInt(g.day) && g.day >= 1 &&
    (g.phase === 'day' || g.phase === 'quota') &&
    nonNegInt(g.ap) && g.ap <= DAILY_AP &&
    nonNegInt(g.meditationDays) && g.meditationDays < MEDITATE_QI_EVERY &&
    isBool(g.wateredToday) && isBool(g.tunaUsedToday) &&
    typeof g.pendingTomorrow === 'object' && g.pendingTomorrow !== null &&
    (g.pendingTomorrow.infusionCharm === undefined || isBool(g.pendingTomorrow.infusionCharm)) &&
    (g.pendingTomorrow.infusionDouble === undefined || isBool(g.pendingTomorrow.infusionDouble)) &&
    typeof g.resources === 'object' && g.resources !== null &&
    nonNegInt(g.resources.stones) && nonNegInt(g.resources.contribution) &&
    nonNegInt(g.resources.qi) && nonNegInt(g.resources.insight) &&
    nonNegInt(g.cultivation) &&
    isInt(g.realm) && g.realm >= 0 && g.realm <= 9 &&
    isInt(g.gongfa) && g.gongfa >= 1 && g.gongfa <= 5 &&
    Array.isArray(g.fields) && g.fields.length >= 1 && g.fields.every(validField) &&
    new Set(g.fields.map((f) => f.id)).size === g.fields.length &&
    typeof g.seeds === 'object' && g.seeds !== null &&
    HERBS.every((h) => nonNegInt(g.seeds[h.id])) &&
    Object.entries(g.seeds).every(([k, v]) => isHerbId(k) && nonNegInt(v)) &&
    typeof g.inventory === 'object' && g.inventory !== null &&
    HERBS.every((h) => nonNegInt(g.inventory[h.id])) &&
    Object.entries(g.inventory).every(([k, v]) => isHerbId(k) && nonNegInt(v)) &&
    // 委托三类状态（v6）：选项 ≤2、每项合法；active 不要求在当月选项内（跨月保留与选项刷新天然错开）
    typeof g.commissions === 'object' && g.commissions !== null &&
    Array.isArray(g.commissions.offers) && g.commissions.offers.length <= 2 &&
    g.commissions.offers.every(validOffer) &&
    isBool(g.commissions.acceptedThisMonth) &&
    // 奇遇三类状态（v7，encounters.md §3.5）+ 挂起机缘（v10，encounter-choices.md §3.5）：
    // 入队 id 白名单、冷却键值合法、传说限次记录无重复；挂起只存 id 且必须是选项表内的特殊/传说档
    typeof g.encounter === 'object' && g.encounter !== null &&
    (g.encounter.queued === null || (isStr(g.encounter.queued) && (ENCOUNTER_IDS as string[]).includes(g.encounter.queued))) &&
    BEAST_PATHS.includes(g.encounter.beastPath) &&
    typeof g.encounter.cooldowns === 'object' && g.encounter.cooldowns !== null &&
    Object.entries(g.encounter.cooldowns).every(([k, v]) => (ENCOUNTER_IDS as string[]).includes(k) && nonNegInt(v)) &&
    Array.isArray(g.encounter.seenOnce) &&
    g.encounter.seenOnce.every((id) => (LEGENDARY_IDS as string[]).includes(id)) &&
    new Set(g.encounter.seenOnce).size === g.encounter.seenOnce.length &&
    (g.encounter.pendingChoice === null || (isStr(g.encounter.pendingChoice) && (CHOICE_ENCOUNTER_IDS as string[]).includes(g.encounter.pendingChoice))) &&
    (g.encounter.pendingChoice === null || !encounterSpent(g, g.encounter.pendingChoice)) &&
    (g.encounter.queued === null || (g.encounter.queued !== g.encounter.pendingChoice && !encounterSpent(g, g.encounter.queued))) &&
    // 市场事件状态（v8，market-events.md §3.2）：current/next 为 null 或事件 id 白名单
    typeof g.market === 'object' && g.market !== null &&
    (g.market.current === null || (isStr(g.market.current) && (MARKET_IDS as string[]).includes(g.market.current))) &&
    (g.market.next === null || (isStr(g.market.next) && (MARKET_IDS as string[]).includes(g.market.next))) &&
    // 灵植图鉴（v9，herb-codex.md §3.3）：全草键齐备、布尔与非负计数
    typeof g.codex === 'object' && g.codex !== null &&
    HERBS.every((h) => {
      const c = g.codex[h.id]
      return typeof c === 'object' && c !== null && isBool(c.unlocked) && nonNegInt(c.harvested) && nonNegInt(c.mutants)
    }) &&
    Object.entries(g.codex).every(([k, v]) => {
      const c = v as unknown as Record<string, unknown>
      return isHerbId(k) && typeof c === 'object' && c !== null && isBool(c.unlocked) && nonNegInt(c.harvested) && nonNegInt(c.mutants)
    }) &&
    // 已校验所有图鉴条目，再核对参悟资格，防止空缺或损坏的图鉴导致读取异常。
    Array.isArray(g.storyArts) && g.storyArts.length <= MUTATION_STORIES.length &&
    new Set(g.storyArts).size === g.storyArts.length &&
    g.storyArts.every(art => !!storyForStudy(g, art)) && validReplies(g) &&
    // 炼丹炉位（v10，DES-LINGZHIJI-ALCHEMY-001 §3.4）：空或 { 丹方白名单, 成丹日正整数 }。
    // doneDay 不做 ≥ day 下限校验：成丹后可多日不领（doneDay < day 是合法挂起态），硬校验会误杀存档
    typeof g.alchemy === 'object' && g.alchemy !== null &&
    (g.alchemy.brewing === null ||
      (typeof g.alchemy.brewing === 'object' &&
        isStr(g.alchemy.brewing.recipe) && g.alchemy.brewing.recipe in ELIXIR_BY_ID &&
        nonNegInt(g.alchemy.brewing.doneDay) && (g.alchemy.brewing.doneDay as number) >= 1)) &&
    // 筑基渡劫（v12，DES-LINGZHIJI-TRIBULATION-001 §3.1）：状态枚举、尝试/最佳计数范围、会话结构
    typeof g.tribulation === 'object' && g.tribulation !== null &&
    (g.tribulation.status === 'none' || g.tribulation.status === 'pending' || g.tribulation.status === 'done') &&
    nonNegInt(g.tribulation.attempts) &&
    nonNegInt(g.tribulation.best) && g.tribulation.best <= 9 &&
    (g.tribulation.session === null || validTribSession(g.tribulation.session)) &&
    typeof g.quizDaily === 'object' && g.quizDaily !== null && isBool(g.quizDaily.done) &&
    // 每日提示次数（v14）：0–QUIZ_DAILY_HINTS 整数；跨现实日清零由 clock.syncRealDay 承担
    isInt(g.quizDaily.hintsUsedToday) && g.quizDaily.hintsUsedToday >= 0 && g.quizDaily.hintsUsedToday <= QUIZ_DAILY_HINTS &&
    typeof g.learning === 'object' && g.learning !== null &&
    (g.learning.currentLib === 'cet4' || g.learning.currentLib === 'cet6') &&
    typeof g.learning.seenMap === 'object' && g.learning.seenMap !== null &&
    Object.values(g.learning.seenMap).every(nonNegInt) &&
    typeof g.learning.libs === 'object' && g.learning.libs !== null &&
    validLibStat(g.learning.libs.cet4) && validLibStat(g.learning.libs.cet6) &&
    typeof g.learning.cards === 'object' && g.learning.cards !== null &&
    Object.entries(g.learning.cards).every(([k, c]) => isStr(k) && validCard(c)) &&
    typeof g.month === 'object' && g.month !== null &&
    nonNegInt(g.month.unpaidStreak) && Array.isArray(g.month.ledger) &&
    g.month.ledger.every((entry) => typeof entry === 'object' && entry !== null && nonNegInt(entry.month) && entry.month >= 1 && isBool(entry.paid) && isStr(entry.detail)) &&
    // 现实日锚与道心连胜（real-day.md §3.6，存档 v2 新增）：数值范围、history 升序去重、milestones 合法、freezes ≤ 上限
    typeof g.realDay === 'object' && g.realDay !== null &&
    nonNegInt(g.realDay.today) &&
    typeof g.streak === 'object' && g.streak !== null &&
    nonNegInt(g.streak.count) && nonNegInt(g.streak.best) && nonNegInt(g.streak.checkins) &&
    isInt(g.streak.lastCheckinDay) && g.streak.lastCheckinDay >= -1 &&
    nonNegInt(g.streak.freezes) && g.streak.freezes <= FREEZE_CAP &&
    Array.isArray(g.streak.milestones) && g.streak.milestones.every((m) => (STREAK_MILESTONES as number[]).includes(m)) &&
    new Set(g.streak.milestones).size === g.streak.milestones.length &&
    (g.streak.milestoneDays === undefined || (Array.isArray(g.streak.milestoneDays) &&
      g.streak.milestoneDays.length <= g.streak.milestones.length &&
      g.streak.milestoneDays.every((v, i, days) => nonNegInt(v) && v <= g.realDay!.today && (i === 0 || v > days[i - 1])))) &&
    Array.isArray(g.streak.history) && g.streak.history.length <= STREAK_HISTORY_MAX &&
    g.streak.history.every((v) => nonNegInt(v)) &&
    g.streak.history.every((v, i) => i === 0 || v > g.streak!.history[i - 1]) &&
    isBool(g.milestoneShown) && isBool(g.tutorialDone) &&
    typeof g.firstJourney === 'object' && g.firstJourney !== null &&
    isBool(g.firstJourney.dismissed) && isBool(g.firstJourney.harvested) &&
    Array.isArray(g.log) && g.log.length <= LOG_MAX &&
    g.log.every(validLogEntry) &&
    nonNegInt(g.rngState)
  if (!ok) return 'BAD_SHAPE'
  // quiz 会话结构（存在时）
  if (g.quizDaily.session) {
    const q = g.quizDaily.session
    const review = q.mode === 'review'
    const count = Array.isArray(q.questions) ? q.questions.length : 0
    const okQ =
      (review ? count > 0 && count <= QUIZ_SIZE : q.mode === 'lesson' && count === QUIZ_SIZE) &&
      (q.lib === 'cet4' || q.lib === 'cet6') &&
      q.questions.every((x) => typeof x === 'object' && x !== null && isStr(x.word) && isStr(x.meaning) &&
        (x.from === 'review' || (!review && x.from === 'new')) && Array.isArray(x.opts) && isStr(x.kind) && QUESTION_KINDS.includes(x.kind) &&
        // spell 题无选项（opts 空）；w2c 四释义含正确释义，c2w/listen 四单词含正确单词（选项语义随题型）
        (x.kind === 'spell'
          ? x.opts.length === 0
          : x.opts.length === 4 && x.opts.every(isStr) && new Set(x.opts).size === 4 &&
            (x.kind === 'w2c' ? x.opts.includes(x.meaning) : x.opts.includes(x.word)))) &&
      ((!review && q.phase === 'learning') || q.phase === 'testing' || q.phase === 'result') &&
      Array.isArray(q.answers) && q.answers.length === count &&
      q.answers.every((a, i) => a === null || (isStr(a) &&
        // spell 题记录玩家输入原文（非空），其余题型必须是本场选项之一
        (q.questions[i].kind === 'spell' ? a.length > 0 : q.questions[i].opts.includes(a)))) &&
      // 逐题提示标记（v14）：null 未用；spell 已用必须为 ''；选择题必须命中该题 opts 且不是正确答案
      // （判对直接复用 quiz.isCorrectChoice，与作答计分同一口径，避免两处各判一遍后漂移）
      Array.isArray(q.hints) && q.hints.length === count &&
      q.hints.every((h, i) => h === null || (isStr(h) && (q.questions[i].kind === 'spell'
        ? h === ''
        : q.questions[i].opts.includes(h) && !isCorrectChoice(q.questions[i], h)))) &&
      isInt(q.idx) && q.idx >= 0 && q.idx < count
    if (!okQ) return 'BAD_SHAPE'
    if (review) {
      if (new Set(q.questions.map((question) => normalize(question.word))).size !== count) return 'BAD_SHAPE'
      const validProgress = q.phase === 'result'
        ? q.idx === count - 1 && q.answers.every((a) => a !== null)
        : q.answers.every((a, i) => i === q.idx || (i < q.idx ? a !== null : a === null))
      if (!validProgress) return 'BAD_SHAPE'
    }
  }
  return null
}

export function load(storage: Storage | null = getStorage()): LoadResult {
  if (!storage) return { ok: false, reason: 'BAD_SHAPE' }
  let raw: string | null
  try {
    raw = storage.getItem(SAVE_KEY)
  } catch {
    return { ok: false, reason: 'BAD_SHAPE' }
  }
  if (!raw) return { ok: false, reason: 'NO_SAVE' } // 无存档与坏档分走 StartScreen 的空档/损坏两个分支
  let data: SaveData
  try {
    data = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'BAD_JSON' }
  }
  if (!data || typeof data !== 'object') return { ok: false, reason: 'BAD_SHAPE' }
  // 版本为正整数且不超前于当前 → 顺序迁移升格后校验（real-day.md §3.6）；当前版本迁移链为空，等价直接验
  if (!isInt(data.version) || data.version < 1 || data.version > SAVE_VERSION) return { ok: false, reason: 'BAD_VERSION' }
  const migrated = applyMigrations(data)
  const shapeErr = validate(migrated.game)
  if (shapeErr) return { ok: false, reason: shapeErr }
  return { ok: true, state: migrated.game, savedAt: data.savedAt, raw }
}

// 导出：JSON(UTF-8) → Base64（save.md §3.4）
export function exportCode(state: GameState): string {
  const data: SaveData = { version: SAVE_VERSION, savedAt: Date.now(), game: state }
  const json = JSON.stringify(data)
  const bytes = new TextEncoder().encode(json)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

// 导入：Base64 → JSON → 版本 → 结构，任一失败保留原档返回 reason
export function importCode(code: string): ImportResult {
  let json: string
  try {
    const bin = atob(code.trim())
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    json = new TextDecoder().decode(bytes)
  } catch {
    return { ok: false, reason: 'BAD_BASE64' }
  }
  let data: SaveData
  try {
    data = JSON.parse(json)
  } catch {
    return { ok: false, reason: 'BAD_JSON' }
  }
  if (!data || typeof data !== 'object') return { ok: false, reason: 'BAD_SHAPE' }
  // 与 load 同口径：正整数且不超前于当前 → 顺序迁移升格后校验，v1 导码可导入（real-day.md §3.6）
  if (!isInt(data.version) || data.version < 1 || data.version > SAVE_VERSION) return { ok: false, reason: 'BAD_VERSION' }
  const migrated = applyMigrations(data)
  const shapeErr = validate(migrated.game)
  if (shapeErr) return { ok: false, reason: shapeErr }
  return { ok: true, state: migrated.game }
}

// 顺序迁移链（save.md §3.3）：每项只把自家源版本升一格，按 data.version 判定是否命中
export const migrations: ((data: SaveData) => SaveData)[] = [
  // v1 → v2（real-day.md §3.6）：补现实日锚与道心连胜默认值；realDay.today 用迁移时刻的当前现实日，旧档连胜从 0 起算。
  // v1 档从未携带 gamesToday，无需补（v5 起该字段已删除）
  (data) => {
    if (data.version !== 1) return data
    return {
      ...data,
      version: 2,
      game: {
        ...data.game,
        realDay: { today: realDayIndex(Date.now()) },
        streak: { count: 0, best: 0, lastCheckinDay: -1, checkins: 0, freezes: 0, milestones: [], history: [] },
      },
    }
  },
  // v2 → v3（farming-depth.md §2）：田块补地力常沃（fertility 1）；lastCrop 留空 = 无茬口记忆。
  // 脏档（fields 缺失/非数组）不在此修复，保持原样交给后续 validate 拦截（迁移必须容错不抛异常）
  (data) => {
    if (data.version !== 2) return data
    return {
      ...data,
      version: 3,
      game: {
        ...data.game,
        ...(Array.isArray(data.game?.fields) ? { fields: data.game.fields.map((f) => ({ ...f, fertility: 1 })) } : {}),
      },
    }
  },
  // v3 → v4（srs-audio.md §3.1）：错词池 + 已见词一次性转为 FSRS 复习卡——
  // 错词 Again（短间隔尽快重现）、已见非错词 Good（长间隔起步）；wrongQueue 字段保留但此后恒空。
  // 学习不存在中间态的词（无 seenMap 记录）不建卡 = new。脏档交 validate 拦截
  (data) => {
    if (data.version !== 3) return data
    const learning = data.game?.learning
    const today = data.game?.realDay?.today ?? 0
    const cards: Record<string, ReturnType<typeof grade>> = {}
    if (learning && typeof learning === 'object' && typeof learning.seenMap === 'object' && learning.seenMap !== null) {
      const wrong = new Set<string>()
      for (const lib of ['cet4', 'cet6'] as const) {
        const q = learning.libs?.[lib]?.wrongQueue
        if (Array.isArray(q)) for (const w of q) wrong.add(w)
      }
      for (const w of Object.keys(learning.seenMap)) {
        cards[w] = grade({}, w, today, !wrong.has(w))
      }
    }
    return {
      ...data,
      version: 4,
      game: {
        ...data.game,
        ...(learning && typeof learning === 'object'
          ? {
              learning: {
                ...learning,
                cards,
                // wrongQueue 在 v4 恒空（字段保留供校验）：迁移时把旧档遗留队列一并清掉，
                // 否则 UI 会展示一个永不更新的僵尸错词池。脏档缺库时字段缺失交 validate 拦截
                libs: learning.libs && typeof learning.libs === 'object'
                  ? {
                      ...learning.libs,
                      cet4: { ...learning.libs.cet4, wrongQueue: [] },
                      cet6: { ...learning.libs.cet6, wrongQueue: [] },
                    }
                  : learning.libs,
              },
            }
          : {}),
      },
    }
  },
  // v4 → v5（time-decouple.md §3.5，T49 时间解耦）：生长期全表 ÷3——生长中田块进度按新旧天数比例折算，
  // 折算后恰达新生长期即置成熟（不丢收成）；删除地力透支 gamesToday 字段；
  // quizDaily.done 语义改为「本现实日已领奖励」，迁移时刻已完成则保持 true（当日不重复发奖）。脏档交 validate 拦截
  (data) => {
    if (data.version !== 4) return data
    // 折算基准：v4 时代的生长期（constants 现值已 ÷3，旧值只能在此留档）
    const OLD_DAYS: Record<string, number> = { qingling: 15, ninglu: 20, ziyun: 30, chisui: 35, longxue: 50, jiuye: 60 }
    const fields = Array.isArray(data.game?.fields)
      ? data.game.fields.map((f) => {
          if (f?.status !== 'growing' || !f.herb) return f
          const oldDays = OLD_DAYS[f.herb]
          const newDays = HERB_BY_ID[f.herb]?.days
          if (!oldDays || !newDays || typeof f.progress !== 'number') return f
          // 功法 Lv2 生长期 −1 对新旧表同向生效：折算后与新 effDays 比对，达标即成熟
          const eff = Math.max(1, newDays - (data.game.gongfa >= 2 ? 1 : 0))
          const progress = Math.round(f.progress * (newDays / oldDays))
          return progress >= eff
            ? { ...f, progress: eff, status: 'mature' as const }
            : { ...f, progress }
        })
      : data.game?.fields
    const realDay = data.game?.realDay
    return {
      ...data,
      version: 5,
      game: {
        ...data.game,
        ...(fields ? { fields } : {}),
        ...(realDay && typeof realDay === 'object'
          ? { realDay: { today: realDay.today } }
          : {}),
      },
    }
  },
  // v5 → v6（cultivation-commissions.md §3.3，T39 委托接引擎）：补空委托状态——
  // 本月选项留空（下月初由 advanceDay 生成，旧档当月不补发），资格与活跃零值
  (data) => {
    if (data.version !== 5) return data
    return {
      ...data,
      version: 6,
      game: { ...data.game, commissions: { offers: [], acceptedThisMonth: false, active: null } },
    }
  },
  // v6 → v7（encounters.md §3.5，T55 奇遇）：补空奇遇状态——无入队、无冷却、传说零记录；
  // 旧档无奇遇历史，从零开始掷（pendingChoice 随 v9→v10 迁移补，此处类型上同步补全）
  (data) => {
    if (data.version !== 6) return data
    return {
      ...data,
      version: 7,
      game: { ...data.game, encounter: { queued: null, cooldowns: {}, seenOnce: [], pendingChoice: null, beastPath: 'unmet' } },
    }
  },
  // v7 → v8（market-events.md §3.2，T57 市场事件）：补空市场状态（当月无事件，下个 15 日正常预掷）；
  // pendingTomorrow.marketMult 全局行情随旧「坊市行情」事件移除，重建仅含 infusionDouble
  (data) => {
    if (data.version !== 7) return data
    const pt = data.game?.pendingTomorrow
    return {
      ...data,
      version: 8,
      game: {
        ...data.game,
        market: { current: null, next: null },
        ...(pt && typeof pt === 'object' ? { pendingTomorrow: { infusionDouble: pt.infusionDouble } } : {}),
      },
    }
  },
  // v8 → v9（herb-codex.md §3.3，T56 图鉴与变异）：草药 6→15——seeds/inventory 补 9 个新键（默认 0）；
  // codex 由库存反推初始解锁（有库存即「获得过」，旧档不丢基础收集感），收获与变异计数从零起。
  // 残缺记录（缺旧 6 草键的脏档）保持原样交 validate 拦截，不静默重建（迁移容错不掩盖坏数据）
  (data) => {
    if (data.version !== 8) return data
    const g = data.game
    const OLD_KEYS: HerbId[] = ['qingling', 'ninglu', 'ziyun', 'chisui', 'longxue', 'jiuye']
    const wellFormed = (r: unknown): r is Record<string, number> =>
      typeof r === 'object' && r !== null && OLD_KEYS.every((k) => typeof (r as Record<string, unknown>)[k] === 'number')
    const seeds = wellFormed(g?.seeds)
      ? (Object.fromEntries(HERBS.map((h) => [h.id, (g.seeds as Record<string, number>)[h.id] ?? 0])) as GameState['seeds'])
      : undefined
    const inventory = wellFormed(g?.inventory)
      ? (Object.fromEntries(HERBS.map((h) => [h.id, (g.inventory as Record<string, number>)[h.id] ?? 0])) as GameState['inventory'])
      : undefined
    const codex = inventory
      ? (Object.fromEntries(
          HERBS.map((h) => [h.id, { unlocked: inventory[h.id] > 0, harvested: 0, mutants: 0 }]),
        ) as GameState['codex'])
      : undefined
    return {
      ...data,
      version: 9,
      game: {
        ...g,
        ...(seeds ? { seeds } : {}),
        ...(inventory ? { inventory } : {}),
        ...(codex ? { codex } : {}),
      },
    }
  },
  // v9 → v10（炼丹坊 DES-LINGZHIJI-ALCHEMY-001 §3.4 + 入定挂起抉择 DES-LINGZHIJI-ECHOICE-001 §3.5，
  // 两功能共享 v10 窗口）：补空炉位（旧档无炼制中丹方，从空炉开始）与挂起机缘（旧档无 pendingChoice，
  // 从零起）；脏档保持原样交 validate 拦截
  (data) => {
    if (data.version !== 9) return data
    const enc = data.game?.encounter
    return {
      ...data,
      version: 10,
      game: {
        ...data.game,
        alchemy: { brewing: null },
        ...(enc && typeof enc === 'object' ? { encounter: { ...enc, pendingChoice: null } } : {}),
      },
    }
  },
  // v10 → v11：仅补杂交灵植的空键，旧字段和未知字段原样交给校验处理。
  (data) => {
    if (data.version !== 10) return data
    const g = data.game
    const ids = HERBS.filter((h) => h.hybrid).map((h) => h.id)
    const seeds = g?.seeds && typeof g.seeds === 'object' ? { ...g.seeds } : g?.seeds
    const inventory = g?.inventory && typeof g.inventory === 'object' ? { ...g.inventory } : g?.inventory
    const codex = g?.codex && typeof g.codex === 'object' ? { ...g.codex } : g?.codex
    for (const id of ids) {
      if (seeds && seeds[id] === undefined) seeds[id] = 0
      if (inventory && inventory[id] === undefined) inventory[id] = 0
      if (codex && codex[id] === undefined) codex[id] = { unlocked: false, harvested: 0, mutants: 0 }
    }
    return { ...data, version: 11, game: { ...g, seeds, inventory, codex } }
  },
  // v11 → v12（DES-LINGZHIJI-TRIBULATION-001 §3.1，筑基渡劫）：补渡劫状态——
  // 旧档 realm≥9 视为已渡（done，不回退不补劫），否则 none（下次修为入账到 520 自然触发 pending）；
  // 会话为空、尝试与最佳归零：旧档无渡劫历史，成绩单按 attempts/best 全零不显示渡劫行，不造假数据
  (data) => {
    if (data.version !== 11) return data
    const realm = data.game?.realm
    return {
      ...data,
      version: 12,
      game: {
        ...data.game,
        tribulation: {
          status: typeof realm === 'number' && realm >= 9 ? 'done' : 'none',
          session: null,
          attempts: 0,
          best: 0,
        },
      },
    }
  },
  // 旧档不强加新手引导，其他存档内容原样保留并继续校验。
  (data) => {
    if (data.version !== 12) return data
    return { ...data, version: 13, game: { ...data.game, firstJourney: { dismissed: true, harvested: false } } }
  },
  // v13 → v14（DES-LINGZHIJI-QUIZ-HINT-001，任务堂答题提示）：补每日提示计数（旧档当日从 0 起算，
  // 不追溯）与进行中测验会话的逐题「未用提示」标记；无会话时 session 保持 null，作答与恢复不受影响
  (data) => {
    if (data.version !== 13) return data
    const session = data.game?.quizDaily?.session
    return {
      ...data,
      version: 14,
      game: {
        ...data.game,
        quizDaily: {
          ...data.game?.quizDaily,
          hintsUsedToday: 0,
          session: session ? { ...session, hints: Array(QUIZ_SIZE).fill(null) } : null,
        },
      },
    }
  },
  // v14 的在途测验均为普通功课，保留题面、进度与逐题提示。
  (data) => {
    if (data.version !== 14) return data
    const session = data.game?.quizDaily?.session
    if (!session) return { ...data, version: 15 }
    return {
      ...data,
      version: 15,
      game: {
        ...data.game,
        quizDaily: { ...data.game.quizDaily, session: { ...session, mode: 'lesson' } },
      },
    }
  },
  // v15 → v16：只恢复已知的单日入定溢出，不掩盖内容损坏或更长的异常日志。
  (data) => {
    if (data.version !== 15) return data
    const game = { ...data.game }
    if (Array.isArray(game.log) && game.log.length === LOG_MAX + 1 && game.log.every(validLogEntry)) {
      game.log = game.log.slice(0, LOG_MAX)
    }
    // 旧版把当天买符和灵泉共用一个开关。有购买记录才补明日效果，无法确认时保留原效果。
    if (game.phase === 'day' && game.pendingTomorrow?.infusionDouble === true && Array.isArray(game.log) &&
        game.log.some((l) => l?.day === game.day && l.title === '使用聚灵符')) {
      game.pendingTomorrow = { infusionCharm: true }
      if (game.log.some((l) => l?.day === game.day - 1 && l.title === '事件 · 灵泉涌出')) {
        game.pendingTomorrow.infusionDouble = true
      }
    }
    // 旧版可能在待决时再次预掷同一机缘，或已经兑现却仍在等待下一日。
    const enc = game.encounter
    if (enc && Array.isArray(enc.seenOnce) && enc.cooldowns) {
      if (enc.queued && ENCOUNTER_IDS.includes(enc.queued) &&
          (enc.queued === enc.pendingChoice || encounterSpent(game, enc.queued))) {
        game.encounter = { ...enc, queued: null }
      }
      if (enc.pendingChoice && (CHOICE_ENCOUNTER_IDS as EncounterId[]).includes(enc.pendingChoice) && encounterSpent(game, enc.pendingChoice)) {
        game.encounter = { ...game.encounter, pendingChoice: null }
      }
    }
    // 旧题可能把 grey 当作 gray 的错误选项。已用提示改排除另一错误项，保留作答与次数。
    const session = game.quizDaily?.session
    if (Array.isArray(session?.hints) && Array.isArray(session.questions)) {
      const hints = session.hints.map((hint, i) => {
        const q = session.questions[i]
        if (!q || (q.kind !== 'c2w' && q.kind !== 'listen') || !isStr(q.word) || !isStr(hint) ||
            !Array.isArray(q.opts) || !q.opts.every(isStr) || !q.opts.includes(hint) ||
            normalize(hint) === normalize(q.word) || !isCorrectChoice(q, hint)) return hint
        return q.opts.find((o) => !isCorrectChoice(q, o) && o !== session.answers?.[i]) ?? hint
      })
      game.quizDaily = { ...game.quizDaily, session: { ...session, hints } }
    }
    // 只有连续打卡且完整保留了全部历史时，才能从旧档还原里程碑日期。
    const st = game.streak
    if (st && Array.isArray(st.milestones) && st.milestones.length && Array.isArray(st.history) &&
        st.checkins === st.count && st.count === st.history.length && st.milestones.every((m) => m <= st.count)) {
      game.streak = { ...st, milestoneDays: st.milestones.map((m) => st.history[m - 1]) }
    }
    return { ...data, version: 16, game }
  },
  // 旧档没有记录未满三天的加速余数，不能从游戏日期推算。
  (data) => data.version === 16
    ? { ...data, version: 17, game: { ...data.game, meditationDays: 0 } }
    : data,
  // 冷却只能证明遇见过，不能反推当时选择，旧档统一从故事开头接续。
  (data) => {
    if (data.version !== 17) return data
    const game = data.game
    if (!game?.encounter) return { ...data, version: 18 }
    return { ...data, version: 18, game: { ...game, encounter: { ...game.encounter, beastPath: 'unmet' } } }
  },
  // 图鉴按既有记录直接开放阅读，旧档从未主动参悟，不自动扣费或发奖。
  (data) => data.version === 18
    ? { ...data, version: 19, game: { ...data.game, storyArts: [] } }
    : data,
  // 来信由真实交付解锁，旧档不回推，不改普通委托或已有故事。
  (data) => data.version === 19
    ? { ...data, version: 20, game: { ...data.game, storyReplies: [], letterDew: 0 } }
    : data,
  // 旧档没有花会记录，原有委托、回信和灵露原样保留。
  (data) => data.version === 20
    ? { ...data, version: 21, game: { ...data.game, storyFairs: [] } }
    : data,
]

export function applyMigrations(data: SaveData): SaveData {
  let cur = data
  for (const m of migrations) cur = m(cur)
  return cur
}
