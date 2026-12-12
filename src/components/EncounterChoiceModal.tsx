import { useRef } from 'react'
import { encounterOf, encounterOptions } from '../game/encounterOptions'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { Btn, Sprite, useModalFocus } from './ui'

// 入定挂起抉择卡（DES-LINGZHIJI-ECHOICE-001 §3.4，唯一新 UI，z-60 模态）：
// 出关回灵田（day 相）后自动弹出；两选项收益无标准答案，选择即结算入账；
// 「暂且搁下」只收卡不清挂起（pendingChoice 留档，下次进游戏 day 相再弹，不腐烂）。
// quota 相不渲染（App 层保证）——月末定额结算完成后自然满足 day 相条件。
export default function EncounterChoiceModal() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const setChoiceDismissedId = useUiStore((s) => s.setChoiceDismissedId)

  const id = g.encounter.pendingChoice!
  const def = encounterOf(g, id)
  const options = encounterOptions(g, id)
  const closeRef = useRef<HTMLDivElement>(null)
  useModalFocus(closeRef, () => setChoiceDismissedId(id))

  if (!options) return null
  return (
    <div className="fixed inset-0 z-[60] bg-gray-900/50 flex items-center justify-center p-4">
      <div ref={closeRef} data-game-modal tabIndex={-1} role="alertdialog" aria-modal="true" aria-label={`机缘待决 · ${def.name}`} className="w-full max-w-md max-h-full overflow-y-auto rounded-2xl bg-gray-50 p-6 shadow-lg flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Sprite sheet="encounter-card-sheet.webp" cols={3} rows={1} col={def.tier === 'legendary' ? 2 : 1} size={56} />
          <h3 className="font-serif text-lg text-info-600 tracking-widest">机缘待决 · {def.name}</h3>
        </div>
        {def.hint && <p className="text-sm text-gray-500 leading-relaxed">「{def.hint}」</p>}
        <div className="flex flex-col gap-2">
          {options.map((opt, i) => (
            <button
              key={opt.label}
              onClick={() => act({ type: 'ENCOUNTER_CHOOSE', option: i as 0 | 1 })}
              className="text-left rounded-xl border border-gray-200 bg-gray-50 hover:bg-primary-50 hover:border-primary-200 transition-colors px-4 py-3"
            >
              <span className="text-sm font-medium text-gray-800">{['A', 'B'][i]} · {opt.label}</span>
              <span className="block mt-1 text-xs text-gray-600">{opt.text}</span>
            </button>
          ))}
        </div>
        {id === 'youngBeast' && g.encounter.beastPath === 'home' && g.realm >= 9 && (
          <p className="text-xs text-gray-600">重开时，选项会随季节和田况变化。</p>
        )}
        <div className="flex justify-end">
          <Btn variant="secondary" className="!min-h-11" onClick={() => setChoiceDismissedId(id)}>暂且搁下</Btn>
        </div>
      </div>
    </div>
  )
}
