import { useRef } from 'react'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { Btn, useModalFocus } from './ui'

// 新手引导（ui.md §4.3）：3 步 overlay；完成或跳过落档 tutorialDone 不再显示
const STEPS = [
  {
    title: '先种一株青灵草',
    text: '入宗备有青灵草种子。点一块空田，花 1 点灵气播种，浇灌后等它长大，也可以加速时光。',
  },
  {
    title: '播种的条件',
    text: '灵植需要相应境界和灵气。累计加速三天可得 1 点灵气。任务堂每日首次完成 10 题也能获得灵气，答错也有奖励。',
  },
  {
    title: '首月定额免罚',
    text: '每月月末需缴纳青灵草 ×15 株（可按折算代替）。首月是适应期，未缴足不处罚；第 2 月起欠缴会扣贡献与灵石。',
  },
]

export default function Tutorial() {
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalFocus(dialogRef)
  const step = useUiStore((s) => s.tutorialStep)
  const setStep = useUiStore((s) => s.setTutorialStep)
  const act = useGameStore((s) => s.act)
  if (step <= 0) return null
  const cur = STEPS[step - 1]
  const finish = (skipJourney = false) => {
    act({ type: 'TUTORIAL_DONE', skipJourney })
    setStep(0)
  }
  return (
    <div className="fixed inset-0 z-[55] bg-gray-900/50 flex items-center justify-center p-4">
      <div ref={dialogRef} data-game-modal tabIndex={-1} role="dialog" aria-modal="true" aria-label="入门指引" className="bg-gray-50 rounded-2xl shadow-lg max-w-md w-full p-7">
        <div className="text-xs text-gold tracking-[0.3em] mb-2">入门指引 {step}/3</div>
        <h3 className="font-serif text-xl text-info-600 tracking-wider mb-3">{cur.title}</h3>
        <p className="text-sm text-gray-700 leading-relaxed">{cur.text}</p>
        <div className="flex items-center justify-between mt-6">
          <button onClick={() => finish(true)} className="min-h-11 px-3 -ml-3 text-xs text-gray-500 hover:text-gray-700">跳过指引</button>
          <div className="flex items-center gap-2">
            {STEPS.map((_, i) => (
              <span key={i} className={`w-2 h-2 rounded-full ${i < step ? 'bg-gold' : 'bg-gray-300'}`} />
            ))}
            <Btn className="ml-3" onClick={() => (step === 3 ? finish() : setStep(step + 1))}>
              {step === 3 ? '开始修行' : '下一步'}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  )
}

