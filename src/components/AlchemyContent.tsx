import { brewDays, canBrew } from '../game/alchemy'
import { assetUrl } from '../assetUrl'
import { ELIXIRS, ELIXIR_BY_ID, HERB_BY_ID, QUOTA_TARGET, REALM_NAMES } from '../game/constants'
import { commissionUse, quotaConverted, quotaProtected } from '../game/economy'
import { REASON_TEXT } from './reasonText'
import { useGameStore } from '../stores/useGameStore'
import { Btn, HerbSprite } from './ui'

// 炼丹坊（DES-LINGZHIJI-ALCHEMY-001 §3.3）：上部炉位卡（空/炼制中/可领取），
// 下部五张丹方列表（材料持有数、消耗、效果、开炼按钮）。开炼 0 AP；材料开炼时一次性扣除不可撤。
// T72 场景化（scenes.md §2.2）：弹层改挂洞府「炼丹坊」页签，逻辑零改动
export default function AlchemyContent() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)

  const brewing = g.alchemy.brewing
  const brewDef = brewing ? ELIXIR_BY_ID[brewing.recipe] : null
  const done = brewing !== null && g.day >= brewing.doneDay
  // 定额储备折算（T66 走查建议②）：跨档炼丹扣料会压低缴纳储备，与大殿定额面板（QuotaPanel）「库存折算合计」同口径实时展示
  const stockConverted = quotaConverted(g.inventory)

  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-5 py-5 sm:px-6 flex flex-col gap-4">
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
          <Btn variant="gold" className="sm:min-h-9" onClick={() => act({ type: 'ALCHEMY_COLLECT' })}>
            领取
          </Btn>
        )}
      </div>

      {/* 定额储备提示（T66 走查建议②）：开炼扣料会降低折算合计，不足定额时黄字提醒 */}
      <p className="text-xs text-gray-500">
        📦 定额储备折算 <span className={`font-medium tabular-nums ${stockConverted < QUOTA_TARGET ? 'text-warning-500' : 'text-gray-700'}`}>{stockConverted}</span>/{QUOTA_TARGET} 株 · 开炼扣料会降低储备
      </p>

      {/* 丹方列表：境界锁行灰显；可开炼时预估剩余定额，禁用时直接说明原因 */}
      <div className="flex flex-col gap-2">
        {ELIXIRS.map((def) => {
          const locked = g.realm < def.realm
          const days = brewDays(g, def.id)
          const blocker = canBrew(g, def.id)
          const ok = blocker === null
          const reason = blocker === 'ALREADY_DONE' ? (done ? '请先领取成丹' : '丹炉使用中') : blocker && REASON_TEXT[blocker]
          const after = stockConverted - quotaConverted(def.herbs)
          const used = ok ? commissionUse(g, def.herbs) : ''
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
                  {days} 天{days < def.days && '（已减 1 天）'} → {def.effect.kind === 'cultivation' ? `修为 +${def.effect.amount}` : `心得 +${def.effect.amount}`}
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
                      <span className={have >= (n ?? 0) ? 'text-success-500' : 'text-error-500'}>（有 {have}）</span>
                    </span>
                  )
                })}
                  <span>· {def.stones} 灵石 · {def.qi} 灵气</span>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {!locked && (
                  <span className={`mr-auto text-xs ${ok && after < QUOTA_TARGET ? 'text-warning-500' : 'text-gray-600'}`}>
                    {reason ?? `开炼后定额储备 ${after}/${QUOTA_TARGET}${after < QUOTA_TARGET ? ' · 需补足' : ''}`}
                    {used && <span className="block text-warning-500">将用掉委托材料 {used}</span>}
                    {ok && after === QUOTA_TARGET && <span className="block text-warning-500">{quotaProtected(g.day) ? '刚好达标，宗门护仓至月末。' : '刚好达标，留意灵雀偷食，可多留一两株。'}</span>}
                  </span>
                )}
                {locked ? (
                  <span className="text-xs text-gray-400">{REASON_TEXT.REALM_LOCKED}</span>
                ) : (
                  <Btn
                    className="sm:min-h-9"
                    variant={ok ? 'primary' : 'secondary'}
                    disabled={!ok}
                    title={ok ? '开炼后材料与灵石灵气一次性扣除，中途不可撤销' : reason ?? '条件不足'}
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

      <p className="text-xs text-gray-500 leading-relaxed">
        游戏日自动推进炼制；加速时光会在丹成时停下。炉位是弟子私产，不受月末定额与收田影响。
      </p>
    </div>
  )
}
