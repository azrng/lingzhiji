import { Btn } from './ui'
import type { FirstJourney, JourneyTip } from '../game/journey'

interface JourneyGuidanceProps {
  firstJourney: FirstJourney | null
  tips: JourneyTip[]
  onFirstAction: (trigger: HTMLButtonElement) => void
  onSkip: () => void
  onTipAction: (id: string) => void
}

// 只负责呈现建议；引导进度和行动由调用方提供。
export default function JourneyGuidance({ firstJourney, tips, onFirstAction, onSkip, onTipAction }: JourneyGuidanceProps) {
  return (
    <div className="flex flex-col gap-2">
      {firstJourney && (
        <section aria-label="首轮修行" className="rounded-3xl border border-primary-200 bg-gray-50/95 px-4 py-2 shadow-lg sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs tracking-widest text-primary-700">首轮修行 · {firstJourney.step} / {firstJourney.total}</div>
            <button type="button" onClick={onSkip} className="min-h-11 px-2 text-sm text-gray-600 underline">跳过引导</button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg tracking-wide text-primary-900">{firstJourney.title}</h2>
              <p className="text-sm leading-5 text-gray-700">{firstJourney.description}</p>
            </div>
            <Btn className="min-h-11 shrink-0 !px-3" onClick={(event) => onFirstAction(event.currentTarget)}>{firstJourney.action}</Btn>
          </div>
        </section>
      )}
      {/* 无事项时收成一行；有事项才展开成卡片 */}
      {(!firstJourney || tips.length > 0) && <section
        aria-label="当前要事"
        className={
          tips.length === 0
            ? 'rounded-3xl border border-primary-200 bg-gray-50/95 px-5 py-2.5 shadow-lg sm:px-7 flex flex-wrap items-baseline gap-x-2'
            : 'rounded-3xl border border-primary-200 bg-gray-50/95 px-4 py-2 shadow-lg sm:px-5'
        }
      >
        {tips.length === 0 ? (
          <>
            <h2 className="font-serif text-base tracking-wider text-info-600">当前要事</h2>
            <p className="text-sm text-gray-600">暂无线索，安心照料灵田。</p>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-serif text-xl tracking-wider text-info-600">当前要事</h2>
              <span className="text-xs text-gray-600">随心安排，不必全部完成</span>
            </div>
            <ul className="mt-2 divide-y divide-primary-100">
              {tips.map((tip) => (
                <li key={tip.id} className="flex items-center justify-between gap-3 py-1">
                  <span className="text-sm leading-6 text-gray-700">{tip.text}</span>
                  <button type="button" onClick={() => onTipAction(tip.id)} className="min-h-11 shrink-0 px-2 text-sm text-primary-700 underline">{tip.action}</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>}
    </div>
  )
}
