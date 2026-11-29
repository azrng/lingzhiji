import { canBrew } from '../game/alchemy'
import { assetUrl } from '../assetUrl'
import { ELIXIRS, ELIXIR_BY_ID, HERB_BY_ID, HERBS, QUOTA_TARGET, REALM_NAMES } from '../game/constants'
import { convertRate } from '../game/economy'
import { REASON_TEXT } from './reasonText'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { Btn, HerbSprite, Modal } from './ui'

// 炼丹坊弹层（DES-LINGZHIJI-ALCHEMY-001 §3.3，唯一新 UI）：上部炉位卡（空/炼制中/可领取），
// 下部五张丹方列表（材料持有数、消耗、效果、开炼按钮）。开炼 0 AP；材料开炼时一次性扣除不可撤。
export default function AlchemyModal() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const setAlchemyOpen = useUiStore((s) => s.setAlchemyOpen)
  const close = () => setAlchemyOpen(false)

  const brewing = g.alchemy.brewing
  const brewDef = brewing ? ELIXIR_BY_ID[brewing.recipe] : null
  const done = brewing !== null && g.day >= brewing.doneDay
  // 定额储备折算（T66 走查建议②）：跨档炼丹扣料会压低缴纳储备，与大殿定额面板（QuotaPanel）「库存折算合计」同口径实时展示
  const stockConverted = HERBS.reduce((a, h) => a + convertRate(h) * g.inventory[h.id], 0)

  return (
    <Modal title="炼丹坊" onClose={close}>
      <div className="flex flex-col gap-4">
        {/* 炉位卡：全局唯一炉位的状态与领取入口 */}
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            done ? 'border-gold/50 bg-gold-pale/40' : 'border-gray-200 bg-gray-50'
          }`}
        >
          {/* 丹炉立绘（roadmap-assets.md #22，T78）：单一造型三态由 UI 区分——空闲灰显、炼制中原样、丹成金光 */}
          {!brewing ? (
            <span className="text-gray-600 flex items-center gap-2">
              <img src={assetUrl('icon-alchemy-furnace.webp')} alt="" aria-hidden width={36} height={36} className="flex-none opacity-50 grayscale" />
              炉位空闲 · 可开新炉
            </span>
          ) : done ? (
            <span className="text-gold-ink font-medium flex items-center gap-2">
              <img src={assetUrl('icon-alchemy-furnace.webp')} alt="" aria-hidden width={36} height={36} className="flex-none fx-glow-gold-img" />
              丹成可领 · {brewDef!.name}
            </span>
          ) : (
            <span className="text-gray-600 flex items-center gap-2">
              <img src={assetUrl('icon-alchemy-furnace.webp')} alt="" aria-hidden width={36} height={36} className="flex-none" />
              ⏳ 炼制中 · <b className="text-gray-800">{brewDef!.name}</b>（剩 {brewing!.doneDay - g.day} 天）
            </span>
          )}
          {done && (
            <Btn variant="gold" className="!min-h-9" onClick={() => act({ type: 'ALCHEMY_COLLECT' })}>
              领取
            </Btn>
          )}
        </div>

        {/* 定额储备提示（T66 走查建议②）：开炼扣料会降低折算合计，不足定额时黄字提醒 */}
        <p className="text-xs text-gray-500">
          📦 定额储备折算 <span className={`font-medium tabular-nums ${stockConverted < QUOTA_TARGET ? 'text-warning-500' : 'text-gray-700'}`}>{stockConverted}</span>/{QUOTA_TARGET} 株 · 开炼扣料会降低储备
        </p>

        {/* 丹方列表：境界锁行灰显；禁用按钮的 title 说明缺什么 */}
        <div className="flex flex-col gap-2">
          {ELIXIRS.map((def) => {
            const locked = g.realm < def.realm
            const blocker = canBrew(g, def.id)
            const ok = blocker === null
            return (
              <div
                key={def.id}
                className={`rounded-xl border px-4 py-3 flex flex-col gap-2 ${locked ? 'border-gray-200 bg-gray-100 opacity-70' : 'border-gray-200 bg-gray-50'}`}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <img src={assetUrl(`icon-elixir-${def.id}.webp`)} alt="" aria-hidden width={32} height={32} className="flex-none" />
                  <span className="font-medium text-gray-800">{def.name}</span>
                  <span className="text-xs rounded-full bg-info-50 text-info-600 px-2 py-0.5">
                    {REALM_NAMES[def.realm]}起
                  </span>
                  <span className="ml-auto text-xs text-gray-500 tabular-nums">
                    {def.days} 天 → {def.effect.kind === 'cultivation' ? `修为 +${def.effect.amount}` : `心得 +${def.effect.amount}`}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap text-xs text-gray-600">
                  {Object.entries(def.herbs).map(([herb, n]) => {
                    const h = HERB_BY_ID[herb as keyof typeof HERB_BY_ID]
                    const have = g.inventory[h.id]
                    return (
                      <span key={herb} className="inline-flex items-center gap-1">
                        <HerbSprite herb={h} size={18} />
                        {h.name}×{n}
                        <span className={have >= (n ?? 0) ? 'text-success-500' : 'text-error-400'}>（有 {have}）</span>
                      </span>
                    )
                  })}
                  <span>· {def.stones} 灵石 · {def.qi} 灵气</span>
                </div>
                <div className="flex items-center justify-end">
                  {locked ? (
                    <span className="text-xs text-gray-400">{REASON_TEXT.REALM_LOCKED}</span>
                  ) : (
                    <Btn
                      className="!min-h-9"
                      variant={ok ? 'primary' : 'secondary'}
                      disabled={!ok}
                      title={ok ? '开炼后材料与灵石灵气一次性扣除，中途不可撤销' : (blocker && REASON_TEXT[blocker]) || '条件不足'}
                      onClick={() => act({ type: 'ALCHEMY_BREW', recipe: def.id })}
                    >
                      开炼
                    </Btn>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <p className="text-xs text-gray-400 leading-relaxed">
          游戏日自动推进炼制；加速时光会在丹成时停下。炉位是弟子私产，不受月末定额与收田影响。
        </p>
        <div className="flex justify-end">
          <Btn variant="secondary" onClick={close}>关闭</Btn>
        </div>
      </div>
    </Modal>
  )
}
