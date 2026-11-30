// 筑基渡劫（DES-LINGZHIJI-TRIBULATION-001）：引擎侧实现（存档 v12）。
// 修为 520 后雷云压顶（pending），开劫抽 9 道限时拼写题：错/超时熄 1 盏心灯，
// 3 盏全灭失败；9 题答完且心灯未尽即筑基（全对 = 金身加发随机杂交种子 ×1）。
// 零惩罚铁律：失败/中途退出零损耗、可无限重试；FSRS 评级照常入账但不发任务堂奖励。
import { HERB_BY_ID, HYBRIDS, TRIB_HEARTS, TRIB_QUESTIONS } from './constants'
import { addLog } from './log'
import { buildQuestion } from './question-types'
import { isCorrectChoice } from './quiz'
import { pick, shuffled, type Rng } from './rng'
import { grade } from './srs'
import type { GameState, QuizQuestion, ReasonCode, TribSession, TribulationState } from './types'
import { entryOf, LIBS, normalize } from './wordbank'

// 零值状态：新档开局与 v11→v12 迁移共用（迁移按 realm≥9 判 done，见 save.ts）
export function defaultTribulation(): TribulationState {
  return { status: 'none', session: null, attempts: 0, best: 0 }
}

// 开劫：pending → 抽 9 题建会话（0 AP）。校验序：状态 → 会话 → 阶段 → 词库规模
export function start(s: GameState, rng: Rng): ReasonCode | null {
  const t = s.tribulation
  if (t.status !== 'pending') return 'TRIB_NOT_PENDING'
  if (t.session) return 'TRIB_IN_PROGRESS'
  // 仅开劫受阶段门控：月末定额交互中拒开（渡劫可等结算完再开，作答类动作不受限）
  if (s.phase !== 'day') return 'INVALID_PHASE'
  const lib = s.learning.currentLib
  const bank = LIBS[lib]
  const libWords = new Set(bank.map((w) => normalize(w.word)))
  // 已学池优先（FSRS state≠0 ∩ 当前库），不足 9 从当前库全池补齐——新词也入劫，释义给足可拼写
  const words = shuffled(
    rng,
    Object.entries(s.learning.cards).filter(([w, c]) => c.state !== 0 && libWords.has(w)).map(([w]) => w),
  ).slice(0, TRIB_QUESTIONS)
  if (words.length < TRIB_QUESTIONS) {
    const rest = shuffled(rng, bank.map((w) => normalize(w.word)).filter((w) => !words.includes(w)))
    words.push(...rest.slice(0, TRIB_QUESTIONS - words.length))
  }
  if (words.length < TRIB_QUESTIONS || new Set(words).size < TRIB_QUESTIONS) return 'LIBRARY_INSUFFICIENT'
  const questions: QuizQuestion[] = []
  for (const norm of words) {
    const entry = entryOf(lib, norm)
    // 全部 spell 题且统一 from='review'（渡劫词均为「考验已学」语义，来源「渡劫」由 UI 层表达）
    const q = entry ? buildQuestion(rng, entry, lib, 'spell', 'review') : null
    if (!q) return 'LIBRARY_INSUFFICIENT'
    questions.push(q)
  }
  t.session = { questions, idx: 0, answers: Array(TRIB_QUESTIONS).fill(null), hearts: TRIB_HEARTS }
  return null
}

// 提交当前题：spell 输入留原文（空输入拒绝——超时走 timeout 通道）
export function answer(s: GameState, choice: string, rng: Rng): ReasonCode | null {
  const session = s.tribulation.session
  if (!session) return 'TRIB_NOT_IN_SESSION'
  if (session.answers[session.idx] !== null) return 'INVALID_TARGET'
  const input = choice.trim()
  if (!input) return 'INVALID_TARGET'
  session.answers[session.idx] = input
  return submit(s, rng)
}

// 倒计时到点：等效提交空答案（answers 留 '' 与未答 null 区分，熄灯走同一结算）
export function timeout(s: GameState, rng: Rng): ReasonCode | null {
  const session = s.tribulation.session
  if (!session) return 'TRIB_NOT_IN_SESSION'
  if (session.answers[session.idx] !== null) return 'INVALID_TARGET'
  session.answers[session.idx] = ''
  return submit(s, rng)
}

// 中途退出：会话作废、attempts+1、status 保持 pending——零损耗择日再渡
export function leave(s: GameState): ReasonCode | null {
  if (!s.tribulation.session) return 'TRIB_NOT_IN_SESSION'
  s.tribulation.session = null
  s.tribulation.attempts += 1
  addLog(s, { kind: 'action', icon: '🌧', title: '暂避雷云', text: '渡劫中断，雷云仍在——无任何损耗，可择日再渡' })
  return null
}

// 作答主结算（answer/timeout 合一）：FSRS 评级 → 心灯 → 失败/推进/成功（tribulation.md §3.2）
function submit(s: GameState, rng: Rng): ReasonCode | null {
  const t = s.tribulation
  const session = t.session!
  const q = session.questions[session.idx]
  const correct = isCorrectChoice(q, session.answers[session.idx])
  // FSRS 评级即时入账（答对 Good / 答错或超时 Again，复用 quiz answer 的评级通道；不发任务堂奖励）
  s.learning.cards[normalize(q.word)] = grade(s.learning.cards, normalize(q.word), s.realDay.today, correct)
  if (!correct) session.hearts -= 1
  // 心灯尽灭即失败结算（优先于推进——第 9 题答错熄灭最后一盏同样算失败）
  if (session.hearts <= 0) {
    t.session = null
    t.attempts += 1
    addLog(s, { kind: 'event', icon: '⛈', title: '雷云未散', text: '心灯尽灭，筑基未成——雷云仍在，可择日再渡（无任何损耗）', neg: true })
    return null
  }
  session.idx += 1
  if (session.idx === TRIB_QUESTIONS) succeed(s, session, rng)
  return null
}

// 成功结算：status=done、realm=9、best 留痕、breakthrough 日志驱动金光与成绩单链；
// 金身（9 题全对）加发随机杂交种子 ×1（沿相融入账口径：seeds + codex.unlocked）
function succeed(s: GameState, session: TribSession, rng: Rng): void {
  const t = s.tribulation
  const solved = session.questions.filter((q, i) => isCorrectChoice(q, session.answers[i])).length
  t.session = null
  t.status = 'done'
  t.best = Math.max(t.best, solved)
  s.realm = 9
  addLog(s, {
    kind: 'breakthrough',
    icon: '⚡',
    title: '突破筑基',
    text: `第 ${t.attempts + 1} 次渡劫 · 击散 ${solved}/${TRIB_QUESTIONS} · 心灯余 ${session.hearts}`,
  })
  if (solved === TRIB_QUESTIONS) {
    const hybrid = pick(rng, HYBRIDS)
    s.seeds[hybrid.id] += 1
    s.codex[hybrid.id].unlocked = true
    addLog(s, {
      kind: 'breakthrough',
      icon: '🏆',
      title: '劫火金身',
      text: `九雷尽散、一灯未灭，获称号「劫火金身」、${HERB_BY_ID[hybrid.id].name}种子 ×1`,
    })
  }
}
