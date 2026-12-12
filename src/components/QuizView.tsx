import { useEffect, useRef, useState, type ReactNode } from 'react'
import { assetUrl } from '../assetUrl'
import { entryOf, LIBS, normalize, spellingPrompt } from '../game/wordbank'
import type { QuizQuestion, QuizSession } from '../game/types'
import { SpellingInput } from './SpellingInput'
import { Btn, useModalFocus } from './ui'

export function QuizFrame({ review = false, onClose, children }: {
  review?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const name = review ? '到期词复习' : '任务堂'
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalFocus(dialogRef, onClose)
  return (
    <div ref={dialogRef} data-game-modal tabIndex={-1} role="dialog" aria-modal="true" aria-label={name}
      onKeyDown={(event) => {
        // 长按提交后焦点会移到下一题或选项，屏蔽浏览器随后产生的连续点击。
        if (event.key === 'Enter' && event.repeat) event.preventDefault()
      }}
      className="fixed inset-0 z-50 overflow-y-auto">
      <div className="fixed inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${assetUrl('scene-library.webp')})` }} aria-hidden />
      <div className="fixed inset-0 bg-gray-900/45" aria-hidden />
      <div className="relative max-w-3xl mx-auto min-h-full flex flex-col px-4 py-3 sm:px-6 sm:py-8">
        <div className="rounded-t-3xl bg-primary-800 px-4 py-3 sm:px-8 sm:py-5 flex items-center justify-between gap-2 sm:gap-4 text-gray-50">
          <div>
            <p className="text-xs tracking-widest text-primary-200">{review ? '青云宗 · 藏经阁' : '青云宗 · 每日功课'}</p>
            <h2 className="mt-1 font-serif text-lg tracking-wide sm:text-2xl sm:tracking-widest">{review ? name : '任务堂 · 辨灵识字'}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={`关闭${name}`} className="rounded-full border border-primary-300 text-gray-50 hover:bg-primary-700 text-2xl leading-none min-w-11 min-h-11">×</button>
        </div>
        <div className="flex-1 rounded-b-3xl bg-gray-50/95 px-4 py-4 sm:px-8 sm:py-8 shadow-lg">{children}</div>
      </div>
    </div>
  )
}

type Speak = (word: string) => Promise<boolean>

function ListenPrompt({ question, answered, onSpeak }: {
  question: QuizQuestion
  answered: boolean
  onSpeak: Speak
}) {
  const [fallback, setFallback] = useState(false)
  const request = useRef(0)
  const play = async () => {
    const id = ++request.current
    const played = await onSpeak(question.word)
    if (!played && id === request.current) setFallback(true)
  }
  useEffect(() => {
    if (!answered) void play()
    return () => { request.current++ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered, question.word])
  return (
    <>
      <div className="text-xs text-primary-700 tracking-widest mb-3" aria-live="polite">
        {fallback ? '听音辨词 · 发音不可用，请根据释义选词' : '听音辨词 · 聆听灵音选词'}
      </div>
      {(fallback || answered) && <div className="mb-3 font-serif text-2xl text-info-600 break-words">{question.meaning}</div>}
      <button type="button" onClick={() => void play()}
        className="min-h-16 min-w-16 rounded-full border-2 border-primary-300 text-3xl hover:bg-primary-100"
        title="再听一次">🔊</button>
    </>
  )
}

// 只在提交后对照本场词库。多个词共用同一释义时不猜测干扰项对应的原词。
function answerNote(lib: QuizSession['lib'], q: QuizQuestion, chosen: string, correct: boolean) {
  if (correct) return null
  if (q.kind === 'spell') {
    const input = normalize(chosen)
    const target = normalize(q.word)
    let pos = 0
    while (pos < input.length && input[pos] === target[pos]) pos++
    if (pos === input.length) return `你的拼写 ${chosen} · 末尾还缺 ${q.word.slice(pos)}`
    if (pos === target.length) return `你的拼写 ${chosen} · 末尾多了 ${chosen.slice(pos)}`
    if (input.slice(pos) === target.slice(pos + 1)) {
      return `你的拼写 ${chosen} · 第 ${pos + 1} 位漏写了 ${q.word[pos]}`
    }
    if (input.slice(pos + 1) === target.slice(pos)) {
      return `你的拼写 ${chosen} · 第 ${pos + 1} 位多写了 ${chosen[pos]}`
    }
    if (input[pos] === target[pos + 1] && input[pos + 1] === target[pos] && input.slice(pos + 2) === target.slice(pos + 2)) {
      return `你的拼写 ${chosen} · 第 ${pos + 1}、${pos + 2} 位顺序颠倒，应为 ${q.word.slice(pos, pos + 2)}`
    }
    return <>你的拼写 {chosen.slice(0, pos)}<b className="text-error-500 underline underline-offset-2">{chosen[pos]}</b>{chosen.slice(pos + 1)} · 第 {pos + 1} 个字符应为 {q.word[pos]}</>
  }
  if (q.kind === 'w2c') {
    const matches = LIBS[lib].filter(entry => entry.meaning === chosen)
    return matches.length === 1 ? `你选的释义对应 ${matches[0].word} · ${chosen}` : null
  }
  const entry = entryOf(lib, normalize(chosen))
  return entry ? `你选了 ${entry.word} · ${entry.meaning}` : null
}

export function QuizTesting({
  session, phonetic, reviewDays, hintsLeft, autoRead, isCorrect, onAnswer, onHint, onNext, onSpeak,
}: {
  session: Pick<QuizSession, 'lib' | 'questions' | 'idx' | 'answers' | 'hints'>
  phonetic: string
  reviewDays?: number
  hintsLeft: number
  autoRead: boolean
  isCorrect: (question: QuizQuestion, choice: string | null) => boolean
  onAnswer: (choice: string) => void
  onHint: () => void
  onNext: () => void
  onSpeak: Speak
}) {
  const questionCount = session.questions.length
  const q = session.questions[session.idx]
  const chosen = session.answers[session.idx]
  const hint = session.hints[session.idx] ?? null
  const [spellInput, setSpellInput] = useState('')
  const [goldFlash, setGoldFlash] = useState(false)
  const progressRef = useRef<HTMLDivElement>(null)
  const optionsRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLDivElement>(null)
  const spellInputRef = useRef<HTMLInputElement>(null)
  const correct = isCorrect(q, chosen)
  const note = chosen === null ? null : answerNote(session.lib, q, chosen, correct)
  const reviewHint = reviewDays === undefined ? null : (
    <span className="ml-2 text-xs text-gray-600">📚 下次复习：{reviewDays === 0 ? '今日' : `${reviewDays} 天后`}</span>
  )
  useEffect(() => {
    if (chosen !== null && q.kind !== 'listen' && autoRead) onSpeak(q.word)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen])
  // 答对金色脉冲（M2c）：在题卡上重放一次性闪光，onAnimationEnd 复位以便下次重放
  useEffect(() => {
    if (chosen !== null && correct) setGoldFlash(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen])
  // 焦点延后到当前按键事件序列结束之后再移：回车提交后若立刻把焦点移到「下一题」，同一次回车的后续事件
  // 会点掉它（答题者看不到对错反馈就跳到了下一题）；回车点「下一题」后立刻聚焦新题第一项，同理会被连带选中
  useEffect(() => {
    setSpellInput('')
    // spell 题无选项，焦点落输入框
    const next = q.kind === 'spell' && chosen === null
      ? spellInputRef.current
      : (chosen === null ? optionsRef.current : nextRef.current)?.querySelector<HTMLButtonElement>('button:not([disabled])')
    const timer = window.setTimeout(() => {
      if (!next) return
      // 上题反馈较长时，浏览器只会滚到首个选项。先带回进度与题干，再保证焦点可见。
      next.focus({ preventScroll: true })
      const context = chosen === null ? progressRef.current : nextRef.current
      context?.scrollIntoView({ block: 'nearest' })
      next.scrollIntoView({ block: 'nearest' })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [session.idx, q.word, q.kind, chosen])
  // 用提示同样延后交还焦点：按钮点完即灰显，焦点留在禁用按钮上会丢到 body；
  // 排除项要等本次渲染提交后才带 disabled，所以首个可选项也在延后回调里现查
  const applyHint = () => {
    onHint()
    window.setTimeout(() => {
      const next = q.kind === 'spell'
        ? spellInputRef.current
        : optionsRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')
      next?.focus()
    }, 0)
  }
  // 题面按题型分流
  const prompt = (() => {
    if (q.kind === 'w2c') {
      return (
        <>
          <div className="text-xs text-primary-700 tracking-widest mb-3">选出正确释义</div>
          <div className="font-serif text-4xl text-info-600 tracking-wide break-words">
            {q.word}
            {phonetic && <span className="ml-2 text-base text-gray-500 font-sans">[{phonetic}]</span>}
          </div>
        </>
      )
    }
    if (q.kind === 'c2w') {
      return (
        <>
          <div className="text-xs text-primary-700 tracking-widest mb-3">释义反选 · 选出对应的英文词</div>
          <div className="font-serif text-3xl text-info-600 break-words">{q.meaning}</div>
        </>
      )
    }
    if (q.kind === 'listen') {
      return <ListenPrompt key={q.word} question={q} answered={chosen !== null} onSpeak={onSpeak} />
    }
    return (
      <>
        <div className="text-xs text-primary-700 tracking-widest mb-3">灵种拼写 · 拼出对应的英文词</div>
        <div className="font-serif text-2xl text-info-600 break-words">{spellingPrompt(q)}</div>
        <div className="mt-3 flex items-center justify-center gap-2">
          <button type="button" onClick={() => onSpeak(q.word)} className="min-h-11 min-w-11 rounded-lg border border-primary-200 hover:bg-primary-100" title="听发音">🔊</button>
          {/* 提示只显露首字母、不代填输入框（quiz-hint.md）：字母从题面现算，不入档 */}
          {chosen === null && hint !== null && <span className="text-sm text-gray-600">首字母：<b className="text-info-600">{q.word.charAt(0)}</b></span>}
        </div>
      </>
    )
  })()
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div ref={progressRef} className="flex items-center gap-3">
        <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
          <div className="h-full bg-primary-500 rounded-full transition-all" style={{ width: `${((session.idx + 1) / questionCount) * 100}%` }} />
        </div>
        <span className="text-xs text-gray-500 whitespace-nowrap">{session.idx + 1}/{questionCount}</span>
      </div>
      {/* 题卡（roadmap-assets.md #10）：拓片纸纹铺底 + 答对金色脉冲，纹理为装饰层不拦截交互 */}
      <div
        className={`relative rounded-2xl bg-primary-50 border border-primary-100 px-3 py-4 sm:px-5 sm:py-8 text-center overflow-hidden${goldFlash ? ' fx-flash-gold' : ''}`}
        onAnimationEnd={() => setGoldFlash(false)}
      >
        <img src={assetUrl('quiz-paper-texture.webp')} alt="" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30" />
        <div className="relative">{prompt}</div>
      </div>
      {q.kind === 'spell' ? (
        chosen === null ? (
          <div className="flex justify-center gap-2 sm:gap-3">
            <SpellingInput inputRef={spellInputRef} value={spellInput} onChange={setSpellInput} onSubmit={onAnswer} />
            <Btn className="shrink-0 max-sm:!px-2" disabled={!spellInput.trim()} onClick={() => onAnswer(spellInput)}>确认拼写</Btn>
          </div>
        ) : null
      ) : (
        <div ref={optionsRef} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {q.opts.map((opt) => {
            // w2c 选项是释义；c2w/listen 选项是单词——正确项统一按题型比对
            const isAnswer = isCorrect(q, opt)
            const picked = chosen === opt
            // 提示排除项（quiz-hint.md）：作答前后都保持灰显划线且不可点，回看时仍认得出被排除的是哪项
            const excluded = hint === opt
            const gone = 'bg-gray-100 border-gray-200 text-gray-400'
            let cls = 'bg-gray-50 border-gray-300 hover:border-primary-400'
            if (excluded) cls = `${gone} line-through`
            else if (chosen !== null) {
              if (isAnswer) cls = 'bg-success-50 border-success-500 text-success-500'
              else if (picked) cls = 'bg-error-50 border-error-400 text-error-500'
              else cls = gone
            }
            return (
              <button
                key={opt}
                disabled={chosen !== null || excluded}
                aria-label={excluded ? `${opt}（提示已排除）` : undefined}
                onClick={() => onAnswer(opt)}
                className={`min-h-12 px-4 py-3 sm:min-h-16 sm:px-5 sm:py-4 rounded-xl text-sm leading-6 border transition-colors text-left focus-visible:outline-2 focus-visible:outline-primary-600 ${cls}`}
              >
                {opt}
              </button>
            )
          })}
        </div>
      )}
      {chosen === null ? (
        <div>
          <Btn
            variant="secondary"
            onClick={applyHint}
            disabled={hint !== null || hintsLeft <= 0}
            title="提示：选择题排除一个错误项，拼写题显露首字母"
          >
            {hint !== null ? '已用提示' : hintsLeft <= 0 ? '今日提示已用完' : `💡 提示（剩 ${hintsLeft}）`}
          </Btn>
        </div>
      ) : (
        <div ref={nextRef} className="flex flex-wrap gap-4 items-center justify-between">
          <div role="status" className="min-w-0 flex-1 basis-60 text-sm break-words leading-6">
            {correct ? (
              <span className="text-success-500">
                ✓ 正确{q.kind === 'spell' && <b className="ml-2 text-lg">{q.word}</b>}
                {reviewHint}
              </span>
            ) : (
              <span className="text-error-500">
                ✗ 正确答案：<b className={q.kind === 'spell' ? 'text-lg text-primary-800' : undefined}>{q.kind === 'w2c' ? q.meaning : q.word}</b>
                {reviewHint}
              </span>
            )}
            {note && <p className="mt-2 text-gray-700 leading-6">{note}</p>}
          </div>
          <Btn onClick={() => onNext()}>{session.idx === questionCount - 1 ? '查看结果' : '下一题'}</Btn>
        </div>
      )}
    </div>
  )
}

export function QuizWrongWords({ wrongs }: { wrongs: QuizQuestion[] }) {
  if (wrongs.length === 0) return null
  return (
    <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
      <div className="text-xs text-gray-500 mb-2">本场错词（已排入复习计划，到期自动重现）</div>
      <div className="flex flex-wrap gap-2">
        {wrongs.map((q) => (
          <span key={q.word} className="text-xs bg-error-50 text-error-500 border border-error-200 rounded-full px-2.5 py-1">
            {q.word} · {q.meaning}
          </span>
        ))}
      </div>
    </div>
  )
}

// 切到结算时先展示成绩。短结果可直接回车确认，错词较多时把焦点留在成绩区，按 Tab 仍可到达确认按钮。
export function QuizResultPanel({ children }: { children: ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const panel = panelRef.current
      if (!panel) return
      const dialog = panel.closest('[data-game-modal]')
      dialog?.scrollTo(0, 0)
      const action = panel.querySelector('button')
      const visible = action && action.getBoundingClientRect().bottom <= window.innerHeight
      if (visible) action.focus({ preventScroll: true })
      else panel.focus({ preventScroll: true })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])
  return <div ref={panelRef} tabIndex={-1} className="flex flex-col gap-5 rounded-2xl">{children}</div>
}

export function QuizReviewResult({ score, total, wrongs, onConfirm }: {
  score: number
  total: number
  wrongs: QuizQuestion[]
  onConfirm: () => void
}) {
  return (
    <QuizResultPanel>
      <div className="rounded-2xl border border-primary-100 bg-primary-50 py-6 text-center">
        <h3 className="font-serif text-xl text-primary-900">本轮复习完成</h3>
        <p className="mt-3 font-serif text-5xl text-primary-800">{score}<span className="text-xl text-gray-600"> / {total}</span></p>
        <p className="mt-2 text-sm text-gray-700">复习计划已更新，今日功课仍可照常完成。</p>
      </div>
      <QuizWrongWords wrongs={wrongs} />
      <div className="flex justify-center">
        <Btn className="!min-h-11 !px-10" onClick={onConfirm}>确认并返回</Btn>
      </div>
    </QuizResultPanel>
  )
}
