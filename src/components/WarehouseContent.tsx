import { convertRate, quotaStock, quotaProtected } from '../game/economy'
import { HERBS, QUOTA_TARGET } from '../game/constants'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { Btn, HerbSprite } from './ui'

// 仓库（T51 方案 A）：成品灵草常驻查看位——各草库存（0 灰显）+ 定额储备折算合计（同坊市/定额口径）。
// T72 场景化（scenes.md §2.2）：弹层改挂洞府「仓库」页签，逻辑零改动。
// 只读不动引擎；出售引导去坊市（坊市承担交易职责，此处不重复）
export default function WarehouseContent() {
  const setScene = useUiStore((s) => s.setScene)
  const g = useGameStore((s) => s.game)
  // 仓库折算合计（本月可缴能力）：与 MarketContent 出售页/QuotaPanel 同一公式
  const { total: ownedTotal, note, free, material } = quotaStock(g)
  const hasAny = HERBS.some((h) => g.inventory[h.id] > 0)

  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-5 py-5 sm:px-6">
      <div className="rounded-xl border border-gold bg-gold-pale px-4 py-3 text-sm text-gold-ink">
        定额储备折算合计：<b>{ownedTotal} / {QUOTA_TARGET}</b> 当量
        {note && <div className="mt-1 text-xs">{note}</div>}
        <div className="mt-1 text-sm leading-6">
          {quotaProtected(g.day) ? '宗门正在护仓' : '每月第 21 天起护仓'}。
          {g.commissions.active && g.commissions.active.reward.kind !== 'dew'
            ? '护仓只看全仓当量，委托材料仍可能被取走。'
            : `灵雀和散修只能取走定额外的灵草。${g.commissions.active ? '已备花材另有保护。' : ''}`}
          出售、炼丹和交委托仍会消耗储备。
        </div>
      </div>
      {!hasAny ? (
        <div className="text-sm text-gray-600 text-center py-8">仓库空空如也 · 去灵田收获吧</div>
      ) : (
        <div className="flex flex-col gap-2.5 mt-4">
          {HERBS.map((h) => {
            const n = g.inventory[h.id]
            return (
              <div key={h.id} className={`flex items-center gap-2 sm:gap-3 rounded-xl px-3 py-2.5 ${n > 0 ? 'bg-gray-100' : 'bg-gray-50 opacity-50'}`}>
                <HerbSprite herb={h} size={30} />
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-800">{h.name} ×{n}</div>
                  <div className="text-xs text-gray-500">每株折算定额 {convertRate(h)} 当量</div>
                  {n > free[h.id] && <div className="text-xs leading-5 text-primary-800">{material}已备 {n - free[h.id]} 株 <span className="inline-block">· 余 {free[h.id]} 株</span></div>}
                </div>
                {n > 0 && <span className="text-xs text-gray-600"><span className="hidden sm:inline">合计</span>折算 {convertRate(h) * n}</span>}
              </div>
            )
          })}
        </div>
      )}
      <div className="flex justify-between items-center mt-5">
        <p className="text-xs text-gray-600">出售灵草请前往坊市（不消耗行动力）</p>
        <Btn onClick={() => setScene('market')}>前往坊市</Btn>
      </div>
    </div>
  )
}
