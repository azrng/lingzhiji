import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { assetUrl } from '../assetUrl'
import { createIdiomDeck, type IdiomDeck, type IdiomQuestion } from '../game/idioms'
import { QuizFrame, QuizPaper } from './QuizFrame'
import { Btn } from './ui'

// 本页只留抽题顺序，切换场景后再打开不会抽回刚做过的五题。作答和成绩随弹层关闭而释放。
let book: IdiomDeck | undefined

async function openBook() {
  book ??= createIdiomDeck(crypto.getRandomValues(new Uint32Array(1))[0])
  return book
}

export function IdiomEntry() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Btn className="!min-h-11" variant="secondary" onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        setOpen(true)
      }}>成语拾字</Btn>
      {open && createPortal(<IdiomGame load={openBook} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

interface Round {
  questions: IdiomQuestion[]
  index: number
  answers: string[]
  firstScore?: number
}

function startRound(questions: IdiomQuestion[], firstScore?: number): Round {
  return { questions, index: 0, answers: [], firstScore }
}

export default function IdiomGame({ load, onClose }: {
  load: (retry: boolean) => Promise<IdiomDeck | null>
  onClose: () => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<'loading' | 'empty' | 'error' | { deck: IdiomDeck; first: Round }>('loading')
  useEffect(() => {
    let active = true
    load(attempt > 0).then(deck => {
      if (active) setState(deck ? { deck, first: startRound(deck.draw()) } : 'empty')
    }).catch(() => { if (active) setState('error') })
    return () => { active = false }
  }, [load, attempt])

  return (
    <QuizFrame name="成语拾字" centered onClose={onClose}>
      {typeof state === 'string' ? (
        <div className="text-center py-12 space-y-4">
          <img src={assetUrl('icon-nav-library.webp')} alt="" onError={event => { event.currentTarget.hidden = true }} className="mx-auto w-16" />
          <p role="status">{state === 'loading' ? '正在翻开成语册…' : state === 'empty' ? '这一册还没有题目' : '成语册没能打开'}</p>
          {state !== 'loading' && <Btn onClick={() => { setState('loading'); setAttempt(n => n + 1) }}>重新翻开</Btn>}
        </div>
      ) : <IdiomRound {...state} onClose={onClose} />}
    </QuizFrame>
  )
}

function IdiomRound({ deck, first, onClose }: { deck: IdiomDeck; first: Round; onClose: () => void }) {
  const [round, setRound] = useState(first)
  const { questions, index, answers, firstScore } = round
  const body = useRef<HTMLDivElement>(null)
  const question = questions[index]
  const choice = answers[index]
  const retrying = firstScore !== undefined
  const total = questions.length
  const correct = (q: IdiomQuestion, i: number) => answers[i] === q.phrase[q.gap]

  useEffect(() => {
    const area = body.current
    if (!area) return
    if (!choice) area.closest('[data-game-modal]')?.scrollTo(0, 0)
    const action = area.querySelector<HTMLButtonElement>('button:enabled')
    // 横屏时，滚到重练按钮会把本轮成绩顶出屏幕。先读成绩，Tab 可直达操作区。
    if (!question && action && action.getBoundingClientRect().bottom > window.innerHeight) {
      area.querySelector('h3')?.focus({ preventScroll: true })
      return
    }
    action?.focus({ preventScroll: true })
    action?.scrollIntoView({ block: 'nearest' })
  }, [round, question, choice])

  if (!question) {
    const missed = questions.filter((q, i) => !correct(q, i))
    const score = total - missed.length
    return (
      <div ref={body} className="text-center space-y-4 sm:space-y-5">
        <div className="relative rounded-xl bg-warning-50 py-5 sm:py-10">
          <QuizPaper className="rounded-xl" />
          <div className="relative">
            <h3 tabIndex={-1} aria-describedby="idiom-score" className="font-serif text-xl text-primary-800 tracking-widest">
              {missed.length ? '本轮拾字完成' : retrying ? '错题全部补齐' : '五题全对'}
            </h3>
            <p id="idiom-score" className="mt-3 font-serif text-5xl text-primary-700">{score}<span className="text-2xl text-gray-600"> / {total}</span></p>
            {retrying && <p className="mt-3 text-sm text-gray-700">首轮答对 {firstScore} / {first.questions.length}</p>}
          </div>
        </div>
        <ul aria-label="本轮回顾" className="divide-y divide-gray-200 max-w-md mx-auto">
          {questions.map((q, i) => (
            <li key={q.phrase} className="flex justify-between items-center gap-2 py-1.5 sm:py-2">
              <span className="font-serif text-base sm:text-lg tracking-widest">{q.phrase}</span>
              {correct(q, i) ? <span className="text-sm text-success-500">✓ 答对</span> :
                <span className="text-sm text-error-500">选了「{answers[i]}」 · 应填「{q.phrase[q.gap]}」</span>}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-center gap-3">
          {missed.length > 0 && <Btn className="!min-h-11" onClick={() => setRound(startRound(deck.retry(missed), firstScore ?? score))}>错题再试（{missed.length}）</Btn>}
          <Btn className="!min-h-11" variant={missed.length ? 'secondary' : 'primary'} onClick={() => setRound(startRound(deck.draw()))}>再来一局</Btn>
          <Btn className="!min-h-11" variant="secondary" onClick={onClose}>结束拾字</Btn>
        </div>
      </div>
    )
  }

  const { phrase, gap, choices, tip, meaning, example } = question
  const answer = phrase[gap]
  const solved = choice === answer
  const pick = (letter: string) => {
    if (!choice) setRound({ ...round, answers: [...answers, letter] })
  }
  return (
    <div ref={body} className="min-h-112 space-y-4 sm:min-h-136 sm:space-y-6"
      onKeyDown={event => {
        if (choice || event.repeat || event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
        if (/^[1-4]$/.test(event.key)) pick(choices[Number(event.key) - 1])
      }}>
      <div className="flex items-center gap-3">
        <span className="text-sm text-primary-700">{retrying ? '错题再试' : '补全成语'}</span>
        <div aria-hidden className="flex flex-1 gap-1.5">
          {questions.map((q, i) => (
            <span key={q.phrase} className={`h-1.5 flex-1 rounded-full ${answers[i]
              ? correct(q, i) ? 'bg-success-500' : 'bg-error-400'
              : i === index ? 'bg-gold' : 'bg-gray-200'}`} />
          ))}
        </div>
        <span className="text-sm tabular-nums text-gray-700">第 {index + 1} / {total} 题</span>
      </div>

      <div className="relative rounded-xl bg-warning-50 py-10 sm:py-14">
        <QuizPaper className="rounded-xl" />
        <h3 id="idiom-prompt" className="relative mx-auto max-w-sm px-4 grid grid-cols-4 gap-2 text-center font-serif text-3xl sm:text-5xl text-primary-900">
          {[...phrase].map((letter, i) => (
            <span key={i} className={`grid place-items-center aspect-square rounded-lg ${i !== gap ? '' : choice
              ? 'bg-primary-700 text-gray-50' : 'border-2 border-dashed border-gold bg-gray-50/75 text-gold-ink'}`}>
              {i === gap && !choice ? <><span aria-hidden>？</span><span className="sr-only">空格</span></> : letter}
            </span>
          ))}
        </h3>
      </div>

      <div role="group" aria-labelledby="idiom-prompt" className="grid grid-cols-4 gap-2 sm:gap-4">
        {choices.map((letter, i) => {
          const style = !choice ? 'bg-gray-50 border-gray-300 hover:bg-primary-50 hover:border-primary-500 shadow-md'
            : letter === answer ? 'bg-success-50 border-success-500 text-success-500'
            : letter === choice ? 'bg-error-50 border-error-400 text-error-500'
            : 'bg-gray-100 border-gray-200 text-gray-500'
          return (
            <button key={letter} type="button" disabled={!!choice} onClick={() => pick(letter)}
              aria-describedby="idiom-prompt" aria-keyshortcuts={String(i + 1)}
              className={`relative min-h-16 sm:min-h-20 rounded-xl border font-serif text-2xl sm:text-3xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 ${style}`}>
              <span className="hidden sm:block absolute left-3 top-2 text-xs font-sans text-gray-500" aria-hidden>{i + 1}</span>
              {letter}
            </button>
          )
        })}
      </div>

      {choice ? (
        <>
          <div className="text-sm sm:text-base leading-6 space-y-2" role="status">
            <p className={solved ? 'text-success-500 font-medium' : 'text-error-500 font-medium'}>
              {solved ? '✓ 答对了' : `你选了「${choice}」，应填「${answer}」`} · {phrase}
            </p>
            {!solved && <p className="text-primary-700"><b>记一记</b>　{tip}</p>}
            <p className="text-gray-800">{meaning}</p>
            <p className="border-l-2 border-gold pl-3 text-gray-700">{example}</p>
          </div>
          <div className="flex justify-end">
            <Btn className="!min-h-11 !px-8" onClick={() => setRound({ ...round, index: index + 1 })}>
              {index + 1 === total ? '查看结果' : '下一题'}
            </Btn>
          </div>
        </>
      ) : (
        <div className="flex gap-2 sm:gap-4 items-center justify-center text-sm text-gray-600 pt-6 sm:pt-4">
          <img src={assetUrl('character-bookworm-thumb.webp')} alt="" onError={event => { event.currentTarget.hidden = true }} className="w-20 sm:w-32" />
          <div>
            <p className="font-serif text-base sm:text-lg text-primary-800">选一字，补入空格。</p>
            <p className="mt-1 text-xs sm:text-sm">免费 · 不限时 · 错题可再试<span className="hidden sm:inline"> · 可按 1 至 4 选字</span></p>
          </div>
        </div>
      )}
    </div>
  )
}
