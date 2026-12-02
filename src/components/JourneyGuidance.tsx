import { Btn } from './ui'
import type { FirstJourney, JourneyTip } from '../game/journey'

interface JourneyGuidanceProps {
  firstJourney: FirstJourney | null
  tips: JourneyTip[]
  onFirstAction: () => void
  onSkip: () => void
  onTipAction: (id: string) => void
}

// 只负责呈现建议；引导进度和行动由调用方提供。
export default function JourneyGuidance({ firstJourney, tips, onFirstAction, onSkip, onTipAction }: JourneyGuidanceProps) {
  return (
    <div className="flex flex-col gap-4">
      {firstJourney && (
        <section aria-label="首轮修行" className="rounded-3xl border border-primary-200 bg-gray-50/95 px-5 py-5 shadow-lg sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs tracking-widest text-primary-700">首轮修行 · {firstJourney.step} / {firstJourney.total}</div>
            <button type="button" onClick={onSkip} className="min-h-11 px-2 text-sm text-gray-600 underline">跳过引导</button>
          </div>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl tracking-wide text-primary-900">{firstJourney.title}</h2>
              <p className="mt-2 text-sm leading-6 text-gray-700">{firstJourney.description}</p>
            </div>
            <Btn className="min-h-11" onClick={onFirstAction}>{firstJourney.action}</Btn>
          </div>
        </section>
      )}
      <section aria-label="当前要事" className="rounded-3xl border border-primary-200 bg-gray-50/95 px-5 py-5 shadow-lg sm:px-7">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-serif text-xl tracking-wider text-info-600">当前要事</h2>
          <span className="text-xs text-gray-600">随心安排，不必全部完成</span>
        </div>
        {tips.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">暂无线索，安心照料灵田。</p>
        ) : (
          <ul className="mt-2 divide-y divide-primary-100">
            {tips.map((tip) => (
              <li key={tip.id} className="flex items-center justify-between gap-3 py-1">
                <span className="text-sm leading-6 text-gray-700">{tip.text}</span>
                <button type="button" onClick={() => onTipAction(tip.id)} className="min-h-11 shrink-0 px-2 text-sm text-primary-700 underline">{tip.action}</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
