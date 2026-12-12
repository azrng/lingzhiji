// 任务堂答题提示单测（quiz-hint.md）：QUIZ_HINT 校验链与零副作用、排除项必为错误项、
// 提示后答对记 Hard、每日次数跨场次共享与跨现实日重置、存档 v13→v14 迁移与脏值拦截
import { describe, expect, it } from 'vitest'
import { indexToDate, syncRealDay } from '../clock'
import { QUIZ_DAILY_HINTS } from '../constants'
import { createInitialState, dispatch } from '../engine'
import { isCorrectChoice } from '../quiz'
import { dueInDays, grade } from '../srs'
import { SAVE_VERSION, applyMigrations, exportCode, importCode, validate, type SaveData } from '../save'
import type { FsrsCardLite, GameState, QuizQuestion, QuizSession } from '../types'

// 固定现实日：FSRS 到期按「现实日索引」计，断言不依赖跑测试的真实日期
const TODAY = 20774

// 手工拼四题型各一道 + 6 道释义题凑满 10 题（c2w/listen/spell 正常游玩数场后才解锁，直接造会话保证确定性）
const mk = (word: string, meaning: string, opts: string[], kind: QuizQuestion['kind'], from: QuizQuestion['from'] = 'new'): QuizQuestion =>
  ({ word, meaning, from, opts, kind })
const W2C = mk('abandon', 'v. 放弃', ['n. 机场', 'v. 放弃', 'n. 角度', 'n. 动物'], 'w2c')
const C2W = mk('harvest', 'n. 收成', ['airport', 'angle', 'harvest', 'animal'], 'c2w', 'review')
const LISTEN = mk('river', 'n. 河流', ['cloud', 'river', 'field', 'seed'], 'listen', 'review')
const SPELL = mk('moon', 'n. 月亮', [], 'spell', 'review')
const FILLERS = ['stone', 'cloud', 'field', 'seed', 'root', 'leaf'].map((w) => mk(w, `n. ${w}`, [`n. ${w}`, 'n. 甲', 'n. 乙', 'n. 丙'], 'w2c'))
const QUESTIONS = [W2C, C2W, LISTEN, SPELL, ...FILLERS]

// 造一场进行中的测验（idx 指向首题），可预设当日已用次数
function inSession(questions: QuizQuestion[] = QUESTIONS, hintsUsedToday = 0): GameState {
  const s = createInitialState(5)
  s.realDay.today = TODAY
  s.quizDaily.hintsUsedToday = hintsUsedToday
  s.quizDaily.session = { mode: 'lesson', lib: 'cet4', questions, idx: 0, answers: Array(10).fill(null), phase: 'testing', hints: Array(10).fill(null) }
  return s
}
const hint = (s: GameState) => dispatch(s, { type: 'QUIZ_HINT' })
// 任意题给一个引擎接受的作答（选择题任意选项、spell 给正确拼写），只用于推进题序
const anyChoice = (q: QuizQuestion) => (q.kind === 'spell' ? q.word : q.opts[0])

describe('QUIZ_HINT 校验链（任一失败零副作用）', () => {
  it('无会话 / 非答题相 → INVALID_TARGET，不扣次数、随机源不推进', () => {
    const none = createInitialState(5)
    const r = hint(none)
    expect(r).toMatchObject({ ok: false, reason: 'INVALID_TARGET' })
    expect(r.state!.quizDaily.hintsUsedToday).toBe(0)
    expect(r.state!.rngState).toBe(none.rngState)

    const learning = inSession()
    learning.quizDaily.session!.phase = 'learning'
    const lr = hint(learning)
    expect(lr).toMatchObject({ ok: false, reason: 'INVALID_TARGET' })
    expect(lr.state!.quizDaily.hintsUsedToday).toBe(0)
  })

  it('本题已作答 / 已用过 → ALREADY_DONE，不重复扣次数', () => {
    const answered = dispatch(inSession(), { type: 'QUIZ_ANSWER', choice: W2C.meaning }).state!
    const ar = hint(answered)
    expect(ar).toMatchObject({ ok: false, reason: 'ALREADY_DONE' })
    expect(ar.state!.quizDaily.hintsUsedToday).toBe(0)

    const used = hint(inSession()).state!
    const ur = hint(used)
    expect(ur).toMatchObject({ ok: false, reason: 'ALREADY_DONE' })
    expect(ur.state!.quizDaily.hintsUsedToday).toBe(1)
  })

  it('当日次数用尽 → NO_HINTS，题面与逐题标记不动', () => {
    const s = inSession(QUESTIONS, QUIZ_DAILY_HINTS)
    const r = hint(s)
    expect(r).toMatchObject({ ok: false, reason: 'NO_HINTS' })
    expect(r.state!.quizDaily.hintsUsedToday).toBe(QUIZ_DAILY_HINTS)
    expect(r.state!.quizDaily.session!.hints).toEqual(Array(10).fill(null))
    expect(r.state!.rngState).toBe(s.rngState)
  })
})

describe('排除项必为错误项', () => {
  it('w2c / c2w / listen：排除项 ∈ opts 且判不为正确答案；题面、作答与其他题标记不动', () => {
    for (const question of [W2C, C2W, LISTEN]) {
      const s = inSession([question, ...QUESTIONS.filter((x) => x !== question)])
      const before = structuredClone(s)
      const r = hint(s)
      expect(r.ok).toBe(true)
      const excluded = r.state!.quizDaily.session!.hints[0]
      expect(question.opts).toContain(excluded)
      expect(isCorrectChoice(question, excluded)).toBe(false)
      // 只写本题标记与当日计数：题面、作答、其余题的标记原样
      expect(r.state!.quizDaily.session!.hints.slice(1)).toEqual(Array(9).fill(null))
      expect(r.state!.quizDaily.session!.questions).toEqual(before.quizDaily.session!.questions)
      expect(r.state!.quizDaily.session!.answers).toEqual(Array(10).fill(null))
      expect(r.state!.quizDaily.hintsUsedToday).toBe(1)
    }
  })

  it('选项歧义（大小写不同的同词都判对）时，正确答案永不被排除', () => {
    const tricky = mk('harvest', 'n. 收成', ['Harvest', 'harvest', 'angle', 'animal'], 'c2w', 'review')
    for (let seed = 1; seed <= 8; seed++) {
      const s = inSession([tricky, ...QUESTIONS.filter((x) => x !== C2W)])
      s.rngState = seed
      const excluded = hint(s).state!.quizDaily.session!.hints[0]
      expect(['angle', 'animal']).toContain(excluded)
    }
  })

  it('spell：标记记空串（首字母由题面现算，不入档）', () => {
    const s = inSession([SPELL, ...QUESTIONS.filter((x) => x !== SPELL)])
    const r = hint(s)
    expect(r.ok).toBe(true)
    expect(r.state!.quizDaily.session!.hints[0]).toBe('')
    expect(r.state!.quizDaily.session!.questions[0]).toEqual(SPELL)
  })

  it('同一存档状态排除同一项（走 rngState，刷新后不变）', () => {
    const s = inSession()
    const a = hint(structuredClone(s)).state!
    const b = hint(structuredClone(s)).state!
    expect(a.quizDaily.session!.hints[0]).toBe(b.quizDaily.session!.hints[0])
    expect(a.rngState).toBe(b.rngState)
  })
})

describe('每日次数：每题一次、每现实日三次、跨场次共享', () => {
  it('同一题不能连用；用满 3 次后第 4 题 NO_HINTS', () => {
    let s = inSession()
    for (const question of [W2C, C2W, LISTEN]) {
      const first = dispatch(s, { type: 'QUIZ_HINT' })
      expect(first.ok).toBe(true)
      expect(dispatch(first.state!, { type: 'QUIZ_HINT' })).toMatchObject({ ok: false, reason: 'ALREADY_DONE' })
      s = dispatch(first.state!, { type: 'QUIZ_ANSWER', choice: question.kind === 'w2c' ? question.meaning : question.word }).state!
      s = dispatch(s, { type: 'QUIZ_NEXT' }).state!
    }
    expect(s.quizDaily.hintsUsedToday).toBe(3)
    expect(dispatch(s, { type: 'QUIZ_HINT' })).toMatchObject({ ok: false, reason: 'NO_HINTS' })
  })

  it('答完本场再开加练：从剩余次数继续扣，新会话逐题标记清空', () => {
    let s = hint(inSession()).state!
    s = dispatch(s, { type: 'QUIZ_ANSWER', choice: W2C.meaning }).state!
    s = dispatch(s, { type: 'QUIZ_NEXT' }).state!
    s = hint(s).state!
    expect(s.quizDaily.hintsUsedToday).toBe(2)
    // 答完余下 9 题（当前停在第 2 题）并确认结果，再开一场（真实词库）
    for (let i = 0; i < 9; i++) {
      const cur = s.quizDaily.session!.questions[s.quizDaily.session!.idx]
      const step = dispatch(s, { type: 'QUIZ_ANSWER', choice: anyChoice(cur) })
      expect(step.ok).toBe(true)
      s = dispatch(step.state!, { type: 'QUIZ_NEXT' }).state!
    }
    const confirmed = dispatch(s, { type: 'QUIZ_CONFIRM' })
    expect(confirmed.ok).toBe(true)
    s = confirmed.state!
    expect(s.quizDaily.session).toBeNull()

    const again = dispatch(s, { type: 'QUIZ_BEGIN' })
    expect(again.ok).toBe(true)
    expect(again.state!.quizDaily.hintsUsedToday).toBe(2) // 加练不重置
    expect(again.state!.quizDaily.session!.hints).toEqual(Array(10).fill(null))
    let t = dispatch(again.state!, { type: 'QUIZ_LEARNED' }).state!
    expect(dispatch(t, { type: 'QUIZ_HINT' }).ok).toBe(true)
    t = dispatch(t, { type: 'QUIZ_HINT' }).state!
    expect(t.quizDaily.hintsUsedToday).toBe(3)
    t = dispatch(t, { type: 'QUIZ_ANSWER', choice: anyChoice(t.quizDaily.session!.questions[0]) }).state!
    t = dispatch(t, { type: 'QUIZ_NEXT' }).state!
    expect(dispatch(t, { type: 'QUIZ_HINT' })).toMatchObject({ ok: false, reason: 'NO_HINTS' })
  })

  it('跨现实日恢复满额，进行中会话的已用标记保留；同现实日 sync 不动', () => {
    const s = hint(inSession()).state!
    s.quizDaily.hintsUsedToday = QUIZ_DAILY_HINTS
    const used = s.quizDaily.session!.hints[0]
    expect(used).not.toBeNull()
    // 同现实日：不重置
    expect(syncRealDay(s, indexToDate(TODAY).getTime()).changed).toBe(false)
    const next = syncRealDay(s, indexToDate(TODAY + 1).getTime()).state
    expect(next.quizDaily.hintsUsedToday).toBe(0)
    expect(next.quizDaily.session!.hints[0]).toBe(used) // 排除项保持，不随跨日重置
    // 恢复后到下一题可再用
    const r = dispatch(next, { type: 'QUIZ_ANSWER', choice: W2C.meaning }).state!
    const moved = dispatch(r, { type: 'QUIZ_NEXT' }).state!
    expect(dispatch(moved, { type: 'QUIZ_HINT' }).ok).toBe(true)
  })
})

describe('提示后答对记 Hard（复习更早），答错不受影响', () => {
  it('新词：Hard 到期早于 Good、晚于 Again，稳定性更低', () => {
    const hard = grade({}, 'w', TODAY, true, true)
    const good = grade({}, 'w', TODAY, true, false)
    const again = grade({}, 'w', TODAY, false)
    // 实测（ts-fsrs 当前参数）：新词 Hard +2 天、Good +3 天、Again +1 天；断言只锁先后次序，
    // 不锁具体天数，避免 FSRS 参数微调让用例随数值一起碎掉
    expect(dueInDays(hard, TODAY)).toBeLessThan(dueInDays(good, TODAY))
    expect(dueInDays(hard, TODAY)).toBeGreaterThan(dueInDays(again, TODAY))
    expect(hard.stability).toBeLessThan(good.stability)
  })

  it('同一张卡再次复习：Hard 仍早于 Good', () => {
    const bases: FsrsCardLite[] = [grade({}, 'hard', TODAY, true, true), grade({}, 'good', TODAY, true, false)]
    for (const base of bases) {
      const cards = { w: base }
      const h = grade(cards, 'w', TODAY, true, true)
      const g = grade(cards, 'w', TODAY, true, false)
      expect(h.due).toBeLessThan(g.due)
    }
  })

  it('答错不论是否用提示都是 Again', () => {
    expect(grade({}, 'w', TODAY, false, true)).toEqual(grade({}, 'w', TODAY, false, false))
  })

  it('作答链端到端：用过提示的题答对入账 Hard，未用入账 Good，用提示仍答错照旧 Again', () => {
    const used = hint(inSession()).state!
    const hinted = dispatch(used, { type: 'QUIZ_ANSWER', choice: W2C.meaning }).state!
    expect(hinted.learning.cards[W2C.word]).toEqual(grade({}, W2C.word, TODAY, true, true))
    const plain = dispatch(inSession(), { type: 'QUIZ_ANSWER', choice: W2C.meaning }).state!
    expect(plain.learning.cards[W2C.word]).toEqual(grade({}, W2C.word, TODAY, true, false))
    const wrong = dispatch(used, { type: 'QUIZ_ANSWER', choice: 'n. 机场' }).state!
    expect(wrong.learning.cards[W2C.word]).toEqual(grade({}, W2C.word, TODAY, false, true))
  })

  it('spell 用提示答对同样记 Hard', () => {
    const s = inSession([SPELL, ...QUESTIONS.filter((x) => x !== SPELL)])
    const r = dispatch(hint(s).state!, { type: 'QUIZ_ANSWER', choice: SPELL.word }).state!
    expect(r.learning.cards[SPELL.word]).toEqual(grade({}, SPELL.word, TODAY, true, true))
  })
})

describe('存档 v13 → v14', () => {
  // v13 形态：quizDaily 无 hintsUsedToday，进行中会话无 hints
  function v13Game(withSession: boolean): GameState {
    const g = createInitialState(5)
    const quizDaily: Record<string, unknown> = { done: false, session: null }
    if (withSession) {
      quizDaily.session = { lib: 'cet4', questions: QUESTIONS, idx: 0, answers: Array(10).fill(null), phase: 'testing' }
    }
    return { ...g, quizDaily } as unknown as GameState
  }

  it('v13 档迁移：补 hintsUsedToday=0 与进行中会话的逐题未用标记；无会话保持 null；其余进度无损', () => {
    const migrated = applyMigrations({ version: 13, savedAt: 1, game: v13Game(true) } as SaveData)
    expect(migrated.version).toBe(SAVE_VERSION)
    expect(migrated.game.quizDaily.hintsUsedToday).toBe(0)
    expect(migrated.game.quizDaily.session!.hints).toEqual(Array(10).fill(null))
    expect(migrated.game.quizDaily.session!.questions).toEqual(QUESTIONS)
    expect(migrated.game.resources).toEqual(createInitialState(5).resources)
    expect(validate(migrated.game)).toBeNull()
    // 迁移后可正常导码并回读
    expect(importCode(exportCode(migrated.game)).ok).toBe(true)

    const noSession = applyMigrations({ version: 13, savedAt: 1, game: v13Game(false) } as SaveData)
    expect(noSession.version).toBe(SAVE_VERSION)
    expect(noSession.game.quizDaily).toEqual({ done: false, hintsUsedToday: 0, session: null })
    expect(validate(noSession.game)).toBeNull()
  })

  it('v14 脏值拦截：次数越界 / 标记长度不符 / 排除了正确答案 / spell 标记非空串', () => {
    const dirty = (mutate: (s: QuizSession, g: GameState) => void) => {
      const g = inSession()
      mutate(g.quizDaily.session!, g)
      return validate(g)
    }
    expect(dirty((_s, g) => { g.quizDaily.hintsUsedToday = QUIZ_DAILY_HINTS + 1 })).toBe('BAD_SHAPE')
    expect(dirty((_s, g) => { g.quizDaily.hintsUsedToday = -1 })).toBe('BAD_SHAPE')
    expect(dirty((_s, g) => { g.quizDaily.hintsUsedToday = 1.5 })).toBe('BAD_SHAPE')
    expect(dirty((s) => { s.hints = Array(9).fill(null) })).toBe('BAD_SHAPE')
    expect(dirty((s) => { s.hints[0] = W2C.meaning })).toBe('BAD_SHAPE') // 排除了正确释义
    expect(dirty((s) => { s.hints[0] = 'n. 不在选项里的释义' })).toBe('BAD_SHAPE')
    expect(dirty((s) => { s.hints[3] = 'm' })).toBe('BAD_SHAPE') // spell 题已用必须为 ''
    expect(dirty((s) => { s.hints[0] = 5 as unknown as string })).toBe('BAD_SHAPE')
    // 合法：排除一个错误释义 / spell 空串
    expect(dirty((s) => { s.hints[0] = 'n. 机场' })).toBeNull()
    expect(dirty((s) => { s.hints[3] = '' })).toBeNull()
  })
})
