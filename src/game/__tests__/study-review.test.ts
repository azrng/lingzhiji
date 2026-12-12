import { describe, expect, it } from 'vitest'
import { syncRealDay } from '../clock'
import { QUIZ_SIZE, REWARD_FULL, REWARD_PASS } from '../constants'
import { createInitialState, dispatch } from '../engine'
import { isCorrectChoice } from '../quiz'
import { applyMigrations, exportCode, importCode, SAVE_VERSION, validate, type SaveData } from '../save'
import { grade } from '../srs'
import type { GameAction, GameState, LibId, QuizQuestion } from '../types'
import { entryOf, LIBS, normalize } from '../wordbank'

const now = new Date(2026, 11, 12, 15).getTime()

function exclusiveWords(lib: LibId) {
  const other = lib === 'cet4' ? 'cet6' : 'cet4'
  return LIBS[lib].map(({ word }) => normalize(word)).filter((word) => !entryOf(other, word))
}

function setDue(game: GameState, word: string, offset = 0) {
  const today = game.realDay.today
  game.learning.cards[word] = { ...grade({}, word, today - 14, true), due: today + offset }
}

function act(game: GameState, action: GameAction) {
  const result = dispatch(game, action)
  expect(result.ok, action.type).toBe(true)
  return result.state
}

function correctChoice(question: QuizQuestion) {
  return question.kind === 'w2c' ? question.meaning : question.word
}

describe('藏经阁到期词复习', () => {
  it.each([0, 3, 8, 12])('日常功课按真实到期量 %i 优先复习，最多八个，足够时至少保留两个新词', (n) => {
    const g = createInitialState(1, now)
    const words = exclusiveWords('cet4').slice(0, n)
    words.forEach((w, i) => setDue(g, w, -i))
    setDue(g, exclusiveWords('cet6')[0], -60)
    const { questions } = act(g, { type: 'QUIZ_BEGIN' }).quizDaily.session!
    expect(questions).toHaveLength(10)
    expect(questions.filter(q => q.from === 'review').map(q => normalize(q.word)).sort())
      .toEqual(words.slice(-8).sort())
    expect(questions.filter(q => q.from === 'new')).toHaveLength(10 - Math.min(8, n))
  })

  it('空词库不会开场，候选按指定库和到期顺序截取十题', () => {
    const game = createInitialState(1, now)
    const words = exclusiveWords('cet6').slice(0, QUIZ_SIZE + 2)
    const future = exclusiveWords('cet6')[QUIZ_SIZE + 2]
    expect(dispatch(game, { type: 'QUIZ_REVIEW_BEGIN', lib: 'cet6' })).toMatchObject({ ok: false, reason: 'NO_DUE_WORDS' })
    setDue(game, exclusiveWords('cet4')[0], -20)
    setDue(game, future, 1)
    words.forEach((word, i) => setDue(game, word, -i))

    const review = act(game, { type: 'QUIZ_REVIEW_BEGIN', lib: 'cet6' })
    const session = review.quizDaily.session!
    expect(session).toMatchObject({ mode: 'review', lib: 'cet6', phase: 'testing' })
    expect(session.questions.map((q) => normalize(q.word))).toEqual(words.slice().reverse().slice(0, QUIZ_SIZE))
    expect(session.questions.every((q) => q.from === 'review')).toBe(true)
    expect(review.learning.currentLib).toBe('cet4')
    expect(dispatch(review, { type: 'QUIZ_BEGIN' })).toMatchObject({ ok: false, reason: 'ALREADY_DONE' })
    expect(dispatch(act(game, { type: 'QUIZ_BEGIN' }), { type: 'QUIZ_REVIEW_BEGIN', lib: 'cet6' }))
      .toMatchObject({ ok: false, reason: 'ALREADY_DONE' })
    expect(importCode(exportCode(review)).state?.quizDaily.session).toEqual(session)
  })

  it('短场跨日恢复，提示与错答按本日安排复习，普通功课仍能领取首场奖励', () => {
    const game = createInitialState(2, now)
    const [first, second] = exclusiveWords('cet4')
    setDue(game, first, -1)
    setDue(game, second)

    let review = act(game, { type: 'QUIZ_REVIEW_BEGIN', lib: 'cet4' })
    const [q1, q2] = review.quizDaily.session!.questions
    review = act(review, { type: 'QUIZ_HINT' })
    expect(review.quizDaily.hintsUsedToday).toBe(1)
    review = act(review, { type: 'QUIZ_ANSWER', choice: correctChoice(q1) })
    expect(review.learning.cards[first]).toEqual(grade(game.learning.cards, first, game.realDay.today, true, true))
    review = act(review, { type: 'QUIZ_NEXT' })
    const reopened = importCode(exportCode(review))
    expect(reopened.ok).toBe(true)
    review = syncRealDay(reopened.state!, now + 86_400_000).state
    expect(review.quizDaily.session).toEqual(reopened.state!.quizDaily.session)
    expect(review.quizDaily.hintsUsedToday).toBe(0)

    const wrong = q2.opts.find((opt) => !isCorrectChoice(q2, opt))!
    const expectedCard = grade(review.learning.cards, second, review.realDay.today, false)
    const resources = review.resources
    const streak = review.streak
    review = act(review, { type: 'QUIZ_ANSWER', choice: wrong })
    expect(review.learning.cards[second]).toEqual(expectedCard)
    review = act(review, { type: 'QUIZ_NEXT' })
    expect(review.quizDaily.session?.phase).toBe('result')
    review = act(review, { type: 'QUIZ_CONFIRM' })
    expect(review.quizDaily).toMatchObject({ done: false, session: null })
    expect(review.resources).toEqual(resources)
    expect(review.streak).toEqual(streak)
    expect(review.learning.libs.cet4).toMatchObject({
      attempts: 2, distinctWords: [first, second], firstCorrect: { hit: 1, total: 2 },
      reviewCorrect: { hit: 1, total: 2 }, sessions: 0,
    })

    let lesson = act(act(review, { type: 'QUIZ_BEGIN' }), { type: 'QUIZ_LEARNED' })
    for (const question of lesson.quizDaily.session!.questions) {
      lesson = act(lesson, { type: 'QUIZ_ANSWER', choice: correctChoice(question) })
      lesson = act(lesson, { type: 'QUIZ_NEXT' })
    }
    lesson = act(lesson, { type: 'QUIZ_CONFIRM' })
    expect(lesson.quizDaily.done).toBe(true)
    expect(lesson.streak.lastCheckinDay).toBe(lesson.realDay.today)
    expect(lesson.resources.contribution).toBe(resources.contribution + REWARD_PASS.contribution)
    expect(lesson.resources.insight).toBe(resources.insight + REWARD_PASS.insight + REWARD_FULL.insight)
    expect(lesson.learning.libs.cet4.sessions).toBe(1)
  })

  it('单题专项可以存档，拦截与题量、进度或题源不符的会话', () => {
    const game = createInitialState(3, now)
    setDue(game, exclusiveWords('cet6')[0])
    const review = act(game, { type: 'QUIZ_REVIEW_BEGIN', lib: 'cet6' })
    expect(review.quizDaily.session?.questions).toHaveLength(1)
    expect(importCode(exportCode(review)).state?.quizDaily.session).toEqual(review.quizDaily.session)

    const invalidAnswers = structuredClone(review)
    invalidAnswers.quizDaily.session!.answers.push(null)
    expect(validate(invalidAnswers)).toBe('BAD_SHAPE')
    const invalidPhase = structuredClone(review)
    invalidPhase.quizDaily.session!.phase = 'result'
    expect(validate(invalidPhase)).toBe('BAD_SHAPE')
    const invalidSource = structuredClone(review)
    invalidSource.quizDaily.session!.questions[0].from = 'new'
    expect(validate(invalidSource)).toBe('BAD_SHAPE')
  })

  it('v14 普通功课保留题面、提示和进度，空会话继续为空', () => {
    const game = createInitialState(4, now)
    let lesson = act(act(game, { type: 'QUIZ_BEGIN' }), { type: 'QUIZ_LEARNED' })
    lesson = act(lesson, { type: 'QUIZ_ANSWER', choice: correctChoice(lesson.quizDaily.session!.questions[0]) })
    lesson = act(act(lesson, { type: 'QUIZ_NEXT' }), { type: 'QUIZ_HINT' })
    const { mode: _mode, ...session } = lesson.quizDaily.session!
    const v14 = { version: 14, savedAt: now, game: { ...lesson, quizDaily: { ...lesson.quizDaily, session } } }
    const migrated = applyMigrations(v14 as SaveData)
    expect(migrated).toEqual({ version: SAVE_VERSION, savedAt: now, game: lesson })
    expect(validate(migrated.game)).toBeNull()
    expect(applyMigrations({ version: 14, savedAt: now, game }).game.quizDaily.session).toBeNull()
  })
})
