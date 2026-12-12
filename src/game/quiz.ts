// 任务堂背单词（quiz.md + srs-audio.md）：抽题与补题链、先学后测、FSRS 复习调度、
// 题型注册表、跨库记录、奖励与学习统计。
// 全部函数在 engine 克隆的 draft 上就地修改，返回失败原因或 null
import {
  FREEZE_CAP, FREEZE_GRANT_EVERY, MILESTONE_REWARD, MILESTONE_TITLES, QUIZ_DAILY_HINTS, QUIZ_PASS, QUIZ_SIZE,
  REWARD_FAIL, REWARD_FULL, REWARD_PASS, STREAK_HISTORY_MAX, STREAK_MILESTONES, REVIEW_LIMIT, passQi,
} from './constants'
import { addLog } from './log'
import { buildQuestion, pickKind } from './question-types'
import { gainCultivation, qiCap } from './progression'
import { pick, shuffled, type Rng } from './rng'
import { dueWords, grade, leastStable } from './srs'
import { entryOf, LIBS, normalize, sameSpelling } from './wordbank'
import type { GameState, Learning, LibId, QuizQuestion, QuizSession, ReasonCode } from './types'

export function dueWordsForLib(cards: Learning['cards'], today: number, lib: LibId): string[] {
  return dueWords(cards, today).filter((word) => entryOf(lib, word) !== undefined)
}

// 抽题（quiz.md §3.2 + srs-audio.md §3.1）：
// 候选顺序 = 到期词（due 升序）→ 新词（未见随机）→ 已学未到期词（稳定性升序兜底补足）
// 进行中的会话不可重开；quizDaily.done 不再拦截——同现实日可加练多场（资源奖励每现实日一次，confirm 内判）
export function beginSession(s: GameState, rng: Rng): ReasonCode | null {
  if (s.quizDaily.session) return 'ALREADY_DONE'
  const lib = s.learning.currentLib
  const bank = LIBS[lib]
  if (bank.length < QUIZ_SIZE) return 'LIBRARY_INSUFFICIENT'

  const cards = s.learning.cards
  const libWords = new Set(bank.map((w) => normalize(w.word)))

  // 复习候选：到期词按到期最早优先（v4 起调度由 cards 承担，旧错词池队列已迁移退役）
  const due = dueWordsForLib(cards, s.realDay.today, lib)
  const chosen = due.slice(0, REVIEW_LIMIT)
  // 新词：当前库未学（无卡）随机
  let news = shuffled(
    rng,
    bank.map((w) => normalize(w.word)).filter((w) => !Object.hasOwn(cards, w) && !chosen.includes(w)),
  ).slice(0, QUIZ_SIZE - chosen.length)
  // 新词不足时先补其余到期词，防止未到期的低稳定性词反复挤掉逾期词。
  const missing = QUIZ_SIZE - chosen.length - news.length
  if (missing > 0) chosen.push(...due.slice(REVIEW_LIMIT, REVIEW_LIMIT + missing))
  // 仍然不足时再按稳定性升序补（最不稳优先，同场 10 词不重复）
  if (chosen.length + news.length < QUIZ_SIZE) {
    const filler = leastStable(cards)
      .filter((w) => libWords.has(w) && !chosen.includes(w) && !news.includes(w))
      .slice(0, QUIZ_SIZE - chosen.length - news.length)
    news = [...news, ...filler]
  }
  const all = [...chosen, ...news]
  if (all.length < QUIZ_SIZE || new Set(all).size < QUIZ_SIZE) return 'LIBRARY_INSUFFICIENT'

  const questions = makeQuestions(s, rng, lib, all, (word) => chosen.includes(word) || Object.hasOwn(cards, word))
  if (!questions) return 'LIBRARY_INSUFFICIENT'
  openSession(s, 'lesson', lib, shuffled(rng, questions))
  return null
}

export function beginReviewSession(s: GameState, rng: Rng, lib: LibId): ReasonCode | null {
  if (s.quizDaily.session) return 'ALREADY_DONE'
  if (lib !== 'cet4' && lib !== 'cet6') return 'INVALID_TARGET'
  const words = dueWordsForLib(s.learning.cards, s.realDay.today, lib).slice(0, QUIZ_SIZE)
  if (words.length === 0) return 'NO_DUE_WORDS'
  const questions = makeQuestions(s, rng, lib, words, () => true)
  if (!questions) return 'REVIEW_UNAVAILABLE'
  openSession(s, 'review', lib, questions)
  return null
}

function makeQuestions(s: GameState, rng: Rng, lib: LibId, words: string[], isReview: (word: string) => boolean) {
  const questions: QuizQuestion[] = []
  for (const norm of words) {
    const entry = entryOf(lib, norm)
    if (!entry) return null
    const from = isReview(norm) ? 'review' : 'new'
    const kind = pickKind(rng, s.learning.libs[lib].sessions, from)
    const q = buildQuestion(rng, entry, lib, kind, from)
    if (!q) return null
    questions.push(q)
  }
  return questions
}

function openSession(s: GameState, mode: QuizSession['mode'], lib: LibId, questions: QuizQuestion[]) {
  s.quizDaily.session = {
    mode,
    lib,
    questions,
    idx: 0,
    answers: Array(questions.length).fill(null),
    phase: mode === 'review' ? 'testing' : 'learning',
    hints: Array(questions.length).fill(null),
  }
  for (const q of questions) s.learning.seenMap[normalize(q.word)] = s.day
}

// 先学后测：看完新词进入测验
export function learned(s: GameState): ReasonCode | null {
  const session = s.quizDaily.session
  if (!session || session.phase !== 'learning') return 'INVALID_TARGET'
  session.phase = 'testing'
  return null
}

// 判对口径按题型分流（srs-audio.md §3.4）：w2c 选项是释义，对 meaning 精确匹配；
// c2w/listen 选项是英文单词、spell 是拼写输入，均按归一化单词比对。
// 引擎计分与 QuizModal 反馈共用本函数，避免两处口径漂移（M2 曾因两处各自判 meaning 出错）
export function isCorrectChoice(q: QuizQuestion, chosen: string | null): boolean {
  if (q.kind === 'w2c') return chosen === q.meaning
  return sameSpelling(chosen ?? '', q.word)
}

// 使用提示（DES-LINGZHIJI-QUIZ-HINT-001，随存档 v14）：本题未作答且未用过、当日次数未尽才生效。
// 选择题用 rng 从错误选项中取一记入 hints（刷新后仍排除同一项，走 rngState 保证可复现）；spell 记 ''
// （显露的首字母由 UI 从题面现算）；只记标记不改题面——作答校验与 FSRS 分流（answer 的 hinted）共用本标记
export function useHint(s: GameState, rng: Rng): ReasonCode | null {
  const session = s.quizDaily.session
  if (!session || session.phase !== 'testing') return 'INVALID_TARGET'
  if (session.answers[session.idx] !== null) return 'ALREADY_DONE'
  if (session.hints[session.idx] !== null) return 'ALREADY_DONE'
  if (s.quizDaily.hintsUsedToday >= QUIZ_DAILY_HINTS) return 'NO_HINTS'
  const q = session.questions[session.idx]
  if (q.kind === 'spell') {
    session.hints[session.idx] = ''
  } else {
    // 错误选项池与判对同口径：w2c 排除正确释义，c2w/listen 排除正确单词
    const wrong = q.opts.filter((opt) => !isCorrectChoice(q, opt))
    if (!wrong.length) return 'INVALID_TARGET'
    session.hints[session.idx] = pick(rng, wrong)
  }
  s.quizDaily.hintsUsedToday += 1
  return null
}

// 作答：以首次作答计分（quiz.md §3.4）；spell 题记录玩家输入（判对口径见 isCorrectChoice）。
// FSRS 评级在作答时即时入账（ALREADY_DONE 保证同题不重复推进），反馈行可直接展示「下次复习 N 天后」；
// 本题用过提示时答对降级 Hard——用提示说明记忆不稳，复习应更早重现（quiz-hint.md）
export function answer(s: GameState, choice: string): ReasonCode | null {
  const session = s.quizDaily.session
  if (!session || session.phase !== 'testing') return 'INVALID_TARGET'
  if (session.answers[session.idx] !== null) return 'ALREADY_DONE'
  const q = session.questions[session.idx]
  if (q.kind === 'spell') {
    const input = choice.trim()
    if (!input) return 'INVALID_TARGET'
    session.answers[session.idx] = input
  } else {
    if (!q.opts.includes(choice)) return 'INVALID_TARGET'
    session.answers[session.idx] = choice
  }
  const correct = isCorrectChoice(q, session.answers[session.idx])
  const usedHint = session.hints[session.idx] !== null
  s.learning.cards[normalize(q.word)] = grade(s.learning.cards, normalize(q.word), s.realDay.today, correct, usedHint)
  return null
}

// 下一题 / 查看结果
export function next(s: GameState): ReasonCode | null {
  const session = s.quizDaily.session
  if (!session || session.phase !== 'testing') return 'INVALID_TARGET'
  if (session.answers[session.idx] === null) return 'ALREADY_DONE'
  if (session.idx === session.questions.length - 1) {
    session.phase = 'result'
  } else {
    session.idx += 1
  }
  return null
}

// 筑基后的修为与每日资源一起领取，专项复习和加练不另发。
export const LESSON_CULTIVATION = 3

// 预览和领奖按同一份规则计算，功法加成先算，实际入账受灵气上限约束。
export function lessonReward(s: GameState, score: number) {
  const pass = score >= QUIZ_PASS
  const offered = pass ? passQi(s.gongfa) : REWARD_FAIL.qi
  const qi = Math.min(offered, Math.max(0, qiCap(s.realm) - s.resources.qi))
  const contribution = pass ? REWARD_PASS.contribution : 0
  const insight = pass ? REWARD_PASS.insight + (score === QUIZ_SIZE ? REWARD_FULL.insight : 0) : REWARD_FAIL.insight
  const cultivation = s.realm >= 9 ? score * LESSON_CULTIVATION : 0
  return { qi, overflow: offered - qi, contribution, insight, cultivation }
}

export function rewardText(reward: ReturnType<typeof lessonReward>) {
  const { qi, overflow, contribution, insight, cultivation } = reward
  return `灵气 +${qi}${overflow ? `（上限溢出 ${overflow}）` : ''}${contribution ? ` · 贡献 +${contribution}` : ''} · 心得 +${insight}${cultivation ? ` · 修为 +${cultivation}` : ''}`
}

// 确认即清空会话。资源奖励锚现实日（time-decouple.md §3.4）：本现实日首场照常发奖，
// 同日加练只更新统计与 FSRS 卡、打卡照常只记一次，不再发资源
export function confirm(s: GameState): ReasonCode | null {
  const session = s.quizDaily.session
  if (!session || session.phase !== 'result') return 'INVALID_TARGET'
  const stat = s.learning.libs[session.lib]
  const isCorrect = (q: QuizQuestion, i: number): boolean => isCorrectChoice(q, session.answers[i])
  let score = 0
  session.questions.forEach((q, i) => {
    const correct = isCorrect(q, i)
    const norm = normalize(q.word)
    stat.attempts += 1
    // 首答口径：该词第一次计入本库统计时记首答正确率；重复作答只加 attempts
    if (!stat.distinctWords.includes(norm)) {
      stat.distinctWords.push(norm)
      stat.firstCorrect.total += 1
      if (correct) stat.firstCorrect.hit += 1
    }
    if (q.from === 'review') {
      stat.reviewCorrect.total += 1
      if (correct) stat.reviewCorrect.hit += 1
    }
    if (correct) score += 1
  })
  s.quizDaily.session = null
  if (session.mode === 'review') {
    addLog(s, {
      kind: 'settle',
      icon: '📚',
      title: `到期词复习 ${score}/${session.questions.length}`,
      text: '学习记录与复习计划已更新',
    })
    return null
  }
  stat.sessions += 1
  const pass = score >= QUIZ_PASS

  if (s.quizDaily.done) {
    // 同现实日加练：不发资源，日志注明口径，避免玩家以为奖励丢失
    addLog(s, {
      kind: 'settle',
      icon: '✅',
      title: `任务堂 ${score}/${QUIZ_SIZE}`,
      text: '今日奖励已领（每现实日一次），本场只更新复习计划与统计',
    })
  } else {
    const reward = lessonReward(s, score)
    s.resources.qi += reward.qi
    s.resources.contribution += reward.contribution
    s.resources.insight += reward.insight
    gainCultivation(s, reward.cultivation)
    addLog(s, {
      kind: 'settle',
      icon: pass ? '✅' : '📘',
      title: `任务堂 ${score}/${QUIZ_SIZE}`,
      text: rewardText(reward) + (pass ? '' : '；错词已排入复习计划'),
    })
  }
  s.quizDaily.done = true
  // 打卡（real-day.md §3.4）：确认结果即算，不看正确率；同现实日多次完成测验只记一次
  checkinStreak(s)
  return null
}

// 道心打卡：QUIZ_CONFIRM 成功且今日未打卡时计数、发护道符、结里程碑（通知走日志派生 toast）
function checkinStreak(s: GameState): void {
  if (s.streak.lastCheckinDay === s.realDay.today) return
  s.streak.lastCheckinDay = s.realDay.today
  s.streak.count += 1
  s.streak.checkins += 1
  if (s.streak.count > s.streak.best) s.streak.best = s.streak.count
  s.streak.history.push(s.realDay.today)
  // 环形保留最近 STREAK_HISTORY_MAX 条（日历热力图数据源）
  if (s.streak.history.length > STREAK_HISTORY_MAX) s.streak.history.splice(0, s.streak.history.length - STREAK_HISTORY_MAX)
  // 护道符：每累计 FREEZE_GRANT_EVERY 次打卡 +1，不超上限（已满则本次不补发）
  if (s.streak.checkins % FREEZE_GRANT_EVERY === 0 && s.streak.freezes < FREEZE_CAP) {
    s.streak.freezes += 1
    addLog(s, {
      kind: 'settle',
      icon: '🧿',
      title: '得护道符',
      text: `累计打卡 ${s.streak.checkins} 次，护道符 +1（余 ${s.streak.freezes}/${FREEZE_CAP}）；漏签时自动护住道心`,
    })
  }
  // 里程碑：count 命中 7/30/100/365 且未发放过 → 灵石奖励 + breakthrough 日志（称号由已达成最高里程碑派生，不存档）
  const hit = STREAK_MILESTONES.find((m) => m === s.streak.count && !s.streak.milestones.includes(m))
  if (hit !== undefined) {
    s.streak.milestones.push(hit)
    s.streak.milestoneDays ??= []
    s.streak.milestoneDays.push(s.realDay.today)
    s.resources.stones += MILESTONE_REWARD[hit]
    addLog(s, {
      kind: 'breakthrough',
      icon: '🌕',
      title: `道心 ${hit} 天 · ${MILESTONE_TITLES[hit]}`,
      text: `灵石 +${MILESTONE_REWARD[hit]}，获称号「${MILESTONE_TITLES[hit]}」`,
    })
  }
}

// 切换词库：不增加当天任务次数或奖励；进行中的测验固定词库不可切（quiz.md §3.4）
export function setLib(s: GameState, lib: LibId): ReasonCode | null {
  if (s.quizDaily.session) return 'ALREADY_DONE'
  s.learning.currentLib = lib
  return null
}
