import { useEffect, useRef, useState } from 'react'
import { assetUrl } from '../assetUrl'
import { loadPrefs, setBgmScene, speak } from '../audio'
import { TRIB_HEARTS, TRIB_QUESTIONS, TRIB_SECONDS } from '../game/constants'
import { isCorrectChoice } from '../game/quiz'
import type { QuizQuestion } from '../game/types'
import { entryOf, normalize, spellingPrompt } from '../game/wordbank'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { Btn, useModalFocus } from './ui'

// 筑基渡劫全屏层（DES-LINGZHIJI-TRIBULATION-001 §3.4，T83）：修为圆满后 9 道劫雷限时拼写，
// 心灯 3 盏容错，3 错/超时失败；零惩罚铁律——失败/退出零损耗可无限重试。
// 天幕以半透明图片叠在深紫背景上，保持浅色文字可读。
// 反馈节奏：对 0.9s / 错或超时 1.5s——引擎 answer/timeout 立即推进/结算，UI 用快照冻结上一题反馈

// 提交反馈快照：会话可能已结算清空（失败/成功路径），反馈渲染只依赖快照
interface Feedback {
  idx: number // 快照题下标（会话清空后无法回查，标题「第 N 道」从这读）
  q: QuizQuestion
  answer: string // 玩家输入原文；超时为 ''
  correct: boolean
  timeout: boolean
  hearts: number // 判定后的心灯余量（熄灭动画与灰显从这读）
}

export default function TribulationScreen() {
  const session = useGameStore((s) => s.game.tribulation.session)
  const status = useGameStore((s) => s.game.tribulation.status)
  const setTribScreen = useUiStore((s) => s.setTribScreen)
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalFocus(dialogRef) // 无 onClose：Escape 不退出渡劫，离开必须点显眼的退出按钮
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [input, setInput] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(TRIB_SECONDS)
  const inputRef = useRef<HTMLInputElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const clearTimerRef = useRef<number | null>(null)

  // 渡劫 BGM：进出切学习曲/灵田曲（沿 QuizModal 先例，仅两种 scene）
  useEffect(() => {
    setBgmScene('study')
    return () => setBgmScene('field')
  }, [])
  useEffect(() => () => { if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current) }, [])

  // 反馈清场定时（对 0.9s / 错或超时 1.5s）
  const scheduleFeedbackClear = (ms: number) => {
    if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current)
    clearTimerRef.current = window.setTimeout(() => setFeedback(null), ms)
  }

  const onSubmit = (raw: string) => {
    const s = useGameStore.getState().game.tribulation.session
    if (!s || feedback) return
    const text = raw.trim()
    if (!text) return
    const q = s.questions[s.idx]
    const correct = isCorrectChoice(q, text)
    // 快照在 act 前取：引擎立即 FSRS 评级并推进/结算
    setFeedback({ idx: s.idx, q, answer: text, correct, timeout: false, hearts: correct ? s.hearts : s.hearts - 1 })
    useGameStore.getState().act({ type: 'TRIB_ANSWER', choice: text })
    if (loadPrefs().autoRead) void speak(q.word)
    scheduleFeedbackClear(correct ? 900 : 1500)
  }

  const onTimeout = () => {
    const s = useGameStore.getState().game.tribulation.session
    if (!s || feedback) return
    const q = s.questions[s.idx]
    setFeedback({ idx: s.idx, q, answer: '', correct: false, timeout: true, hearts: s.hearts - 1 })
    useGameStore.getState().act({ type: 'TRIB_TIMEOUT' })
    scheduleFeedbackClear(1500)
  }

  const onLeave = () => {
    // 先关屏再作废：终局判定以会话清空为准，leave 主动关屏避免失败屏一闪
    setTribScreen(false)
    useGameStore.getState().act({ type: 'TRIB_LEAVE' })
  }

  // 终局判定：反馈展示完且会话已清空——成功让位金光（z-80）+ 筑基成绩单（z-65）；
  // 失败（status 仍 pending）渲染失败屏；离开路径已主动关屏不进这里
  useEffect(() => {
    if (session || feedback) return
    if (useGameStore.getState().game.tribulation.status === 'done') setTribScreen(false)
  }, [session, feedback, setTribScreen])
  // 失败屏焦点落「回灵田」
  useEffect(() => {
    if (!session && !feedback && status === 'pending') backRef.current?.focus()
  }, [session, feedback, status])

  // 倒计时：反馈期间冻结；新题或反馈结束时重置满秒并聚焦输入框（刷新恢复当前题计时重置）
  useEffect(() => {
    if (!session || feedback) return
    setSecondsLeft(TRIB_SECONDS)
    setInput('')
    inputRef.current?.focus()
    let left = TRIB_SECONDS
    const timer = window.setInterval(() => {
      left -= 1
      setSecondsLeft(Math.max(0, left))
      if (left <= 0) {
        window.clearInterval(timer)
        onTimeout()
      }
    }, 1000)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.idx, feedback])

  const fb = feedback
  // 成功帧防闪烁：done 且无会话无反馈交白帧（终局 effect 随即关屏）
  if (!session && !fb && status === 'done') return null
  // 失败屏提前独立分支：此帧 session/fb 均空，若继续向下求值 session!.questions 会抛
  // TypeError 导致整树卸载白屏（e2e 第 9 例曾因此崩溃），题面变量只在非失败分支求值
  if (!session && !fb) {
    return (
      <div
        ref={dialogRef}
        data-game-modal
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="雷云未散"
        className="fixed inset-0 z-[65] fx-trib-bg overflow-y-auto"
      >
        <TribulationBackdrop />
        <div className="relative min-h-full flex flex-col items-center justify-center gap-4 px-6 py-12 text-center">
          <div className="text-6xl" aria-hidden>⛈</div>
          <h2 className="font-serif text-3xl text-gold-pale tracking-widest">雷云未散</h2>
          <p className="text-sm text-gray-300 leading-relaxed">
            心灯尽灭，筑基未成。<br />
            天劫无损分毫——雷云仍在，可择日再渡（无任何损耗）。
          </p>
          <button
            ref={backRef}
            onClick={() => setTribScreen(false)}
            className="mt-2 px-10 py-3 rounded-lg text-sm font-medium transition-colors select-none bg-gold text-gray-900 hover:bg-warning-200"
          >
            回灵田
          </button>
        </div>
      </div>
    )
  }
  // 反馈期间从快照渲染上一题（会话可能已被失败/成功结算清空）
  const q = fb ? fb.q : session!.questions[session!.idx]
  const hearts = fb ? fb.hearts : session!.hearts
  const idx = fb ? fb.idx : session!.idx
  const phonetic = entryOf(useGameStore.getState().game.learning.currentLib, normalize(q.word))?.phonetic ?? ''

  return (
    <div
      ref={dialogRef}
      data-game-modal
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="筑基天劫"
      className="fixed inset-0 z-[65] fx-trib-bg overflow-y-auto"
    >
      <TribulationBackdrop />
      <div className="relative max-w-2xl mx-auto min-h-full flex flex-col px-4 py-6 sm:px-6 sm:py-10">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs tracking-widest text-primary-200">修为圆满 · 天劫将至</p>
              <h2 className="mt-1 font-serif text-2xl tracking-widest text-gold-pale">⚡ 筑基天劫</h2>
            </div>
            <div className="text-sm text-gold-pale tabular-nums">第 {idx + 1}/{TRIB_QUESTIONS} 道</div>
          </div>

          {/* 读屏保留心灯余量，图片只负责区分亮灭状态。 */}
          <div role="img" className="mt-5 flex items-center justify-center gap-3" aria-label={`心灯余 ${hearts}/${TRIB_HEARTS}`}>
            {Array.from({ length: TRIB_HEARTS }, (_, i) => (
              <img
                key={i}
                src={assetUrl(i < hearts ? 'icon-heart-lamp.webp' : 'icon-heart-lamp-off.webp')}
                alt=""
                aria-hidden
                className={`h-12 w-10 object-contain select-none ${fb && !fb.correct && i === fb.hearts ? 'fx-trib-heart-out' : ''}`}
              />
            ))}
          </div>

          {/* 倒计时：反馈期间冻结在剩余值；≤5s 转红催促 */}
          <div className="mt-4 flex items-center gap-3">
            <div className="w-full h-2 bg-primary-900/60 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${secondsLeft <= 5 ? 'bg-error-400' : 'bg-gold'}`}
                style={{ width: `${(secondsLeft / TRIB_SECONDS) * 100}%` }}
              />
            </div>
            <span className="text-sm tabular-nums text-gold-pale whitespace-nowrap" role="timer">⏳ {secondsLeft}s</span>
          </div>

          {/* 题卡：拓片纸纹铺底，答对金色脉冲（沿 QuizModal 题卡样式） */}
          <div className={`relative mt-5 rounded-2xl bg-gray-50/95 border border-gold/40 px-5 py-8 text-center overflow-hidden${fb?.correct ? ' fx-flash-gold' : ''}`}>
            <div className="text-xs text-primary-700 tracking-widest mb-3">劫雷考校 · 拼出对应的英文词</div>
            <div className="font-serif text-3xl text-info-600 break-words">{spellingPrompt(q)}</div>
            <div className="mt-3 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void speak(q.word)}
                aria-label={`朗读 ${q.word}`}
                title="听发音"
                className="min-h-9 min-w-9 rounded-lg border border-primary-200 text-base leading-none hover:bg-primary-100"
              >🔊</button>
              {phonetic && <span className="text-sm text-gray-500">[{phonetic}]</span>}
            </div>
          </div>

          {/* 作答行：作答中是输入框；反馈期间展示正确拼写与判定 */}
          <div className="mt-5">
            {/* 反馈区覆盖天幕图片，使用浅色文字保持可读。 */}
            {fb ? (
              <div className="text-center">
                <div className="font-serif text-2xl tracking-widest text-gray-50 select-none">{q.word}</div>
                <div role="status" className="mt-3 text-sm">
                  {fb.correct ? (
                    <span className="text-success-200">✓ 劫雷击散</span>
                  ) : fb.timeout ? (
                    <span className="text-error-100">⏳ 限时已过，心灯熄灭 · 正确拼写见上</span>
                  ) : (
                    <span className="text-error-100">✗ 「{fb.answer}」不正确，心灯熄灭 · 正确拼写见上</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex justify-center gap-3">
                {/* 同任务堂拼写行（T90）：窄屏放不下时只让输入框收缩，按钮保持单行 */}
                <input
                  ref={inputRef}
                  aria-label="拼写英文单词"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || !input.trim()) return
                    // 等这次按键的事件序列走完再提交：末题或第 3 次答错时，同步提交会让成绩单 / 失败屏
                    // 在按键中途挂载并夺走焦点，同一次回车就会点掉「回到灵田」（成绩单一闪即关且不再出现）。
                    // 提交前确认输入框仍在屏上：反馈期间输入框不渲染，可挡住同一按键重复排入的提交
                    window.setTimeout(() => { if (inputRef.current) onSubmit(input) }, 0)
                  }}
                  className="min-h-12 w-64 min-w-0 rounded-xl border border-gray-300 bg-gray-50 px-4 font-serif text-lg tracking-widest"
                  placeholder="拼出英文词"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
                <Btn variant="gold" className="shrink-0" disabled={!input.trim()} onClick={() => onSubmit(input)}>渡雷</Btn>
              </div>
            )}
          </div>

          <div className="mt-auto pt-8 flex justify-center">
            <Btn variant="secondary" onClick={onLeave}>退出渡劫（择日再渡，零损耗）</Btn>
          </div>
        </div>
    </div>
  )
}

// 背景和电光均为装饰层，不拦截交互。
function TribulationBackdrop() {
  return <>
    <img src={assetUrl('scene-tribulation.webp')} alt="" aria-hidden className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-30" />
    <div aria-hidden className="fx-trib-lightning pointer-events-none fixed inset-0" />
  </>
}
