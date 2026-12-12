import { useState } from 'react'
import { assetUrl } from '../assetUrl'
import { HERB_BY_ID } from '../game/constants'
import { quotaConverted } from '../game/economy'
import { offerItems, offerPreview, offerText, rewardText, snapshot } from '../game/commissions'
import type { CommissionReward } from '../game/commissions'
import { useGameStore } from '../stores/useGameStore'
import { Btn, HerbSprite } from './ui'

// 灵植堂委托（cultivation-commissions.md §3.4/§4）：真实引擎数据（存档 v6），
// 快照由 GameState 派生，动作走 engine dispatch。定额储备 = 仓库折算合计（同 QuotaModal 口径），交付扣库存会降低它。
// T73 场景化（scenes.md §2.2）：弹层改挂藏经阁「委托」页签，逻辑零改动
export default function CommissionContent() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const snap = snapshot(g)
  const [rewardFlash, setRewardFlash] = useState<CommissionReward | null>(null)

  // 仓库折算合计（本月可缴能力）；交付预览 = 合计 − 目标草折算
  const ownedTotal = quotaConverted(g.inventory)
  const active = snap.active
  const activeItems = active ? offerItems(active) : []
  const preview = active ? offerPreview(g, active) : null
  const activeShort = !!preview?.missing

  const deliver = () => {
    // 成功后以接取时的活跃委托展示奖励一次；库存不足被按钮禁用兜底（引擎侧同样校验）
    const reward = active!.reward
    if (act({ type: 'COMMISSION_DELIVER' }).ok) setRewardFlash(reward)
  }
  const abandon = () => {
    act({ type: 'COMMISSION_ABANDON' })
    setRewardFlash(null)
  }
  const accept = (id: string) => act({ type: 'COMMISSION_ACCEPT', offerId: id })

  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-5 py-5 sm:px-6">
      <h3 className="font-serif text-base sm:text-lg sm:tracking-widest text-gray-800 flex items-center gap-2"><img src={assetUrl('icon-commission.webp')} alt="" aria-hidden className="w-9 h-9 object-contain" />灵植堂委托 · 第 {snap.month} 月</h3>
      <div className="flex flex-col gap-3 mt-3">
        {rewardFlash && (
          <div className="text-sm text-success-500 bg-success-50 border border-success-200 rounded-xl px-4 py-3">
            ✓ 交付成功：{rewardText(rewardFlash)} · 本月定额储备已同步更新
          </div>
        )}

        {/* 定额储备总览：交付委托会因扣库存而降低此值，预览在活跃区细说 */}
        <div className="bg-gold-pale border border-gold rounded-xl p-4 text-sm text-gold-ink">
          宗门定额储备 <b>{ownedTotal} / {snap.quotaTarget}</b> 株当量
          <div className="text-xs mt-1">每月可接一份，交付会消耗储备。放弃后次月才能再接。</div>
        </div>

        {active && preview ? (
          <>
            <div className="flex flex-wrap items-center gap-3 bg-gray-100 rounded-xl px-3 py-3">
              {/* 交付目标每种草各出一个图标：组合委托能一眼看出要两种，单草委托与原来一致 */}
              <div className="flex items-center gap-1">
                {activeItems.map((item) => <HerbSprite key={item.herb} herb={HERB_BY_ID[item.herb]} size={30} />)}
              </div>
              <div className="flex-1 min-w-32 text-sm">
                <b>{offerText(active)}</b>
                <div className="text-xs text-gray-500">奖励：{rewardText(active.reward)}</div>
                {active.extra && <div className="text-xs text-primary-700">这两种灵草相邻并同时成熟时，先收任意一株可获得杂交种。</div>}
              </div>
              <div className="text-xs text-right text-gray-500">
                {activeItems.map((item) => <div key={item.herb}>{HERB_BY_ID[item.herb].name} {snap.inventory[item.herb] ?? 0}/{item.count}{(snap.inventory[item.herb] ?? 0) < item.count && <span className="text-error-500"> · 还缺 {item.count - (snap.inventory[item.herb] ?? 0)}</span>}</div>)}
              </div>
            </div>

            {/* 交付预览（§4：库存扣减与定额影响主动确认区） */}
            <div className="rounded-xl border border-primary-200 bg-primary-50 px-4 py-3 text-sm text-gray-700">
              按当前行情可卖 {preview.value} 灵石 · 折算 {preview.cost} 当量
              {preview.after === null
                ? <div className="text-xs mt-1">材料未齐，补齐后可查看交付后储备。</div>
                : <div>交付后定额储备 <b>{ownedTotal} → {preview.after}</b> 当量
                  {preview.after < snap.quotaTarget && (
                    <span className="ml-1 text-warning-500">还差 {snap.quotaTarget - preview.after}，月末需补足</span>
                  )}
                </div>}
            </div>

            <div className="flex justify-end gap-3">
              <Btn variant="secondary" onClick={abandon} title="放弃不扣库存、不处罚；本月接取资格仍消耗，下月刷新新委托">放弃委托</Btn>
              <Btn onClick={deliver} disabled={activeShort}
                title={activeShort ? '库存不足，请查看各灵草缺口' : '交付后扣除灵草并发放奖励，只结算一次'}>交付</Btn>
            </div>
          </>
        ) : snap.acceptedThisMonth ? (
          <p className="text-sm text-gray-500 text-center py-4">本月委托已接取（资格已消耗）· 下月刷新新委托</p>
        ) : snap.offers.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-4">本月暂无可接委托 · 下月初刷新</p>
        ) : (
          snap.offers.map((offer) => {
            const plan = offerPreview(g, offer)
            return (
              <div key={offer.id} className="flex flex-wrap items-center gap-2 sm:gap-3 bg-gray-100 rounded-xl px-3 py-3">
                <div className="flex flex-col sm:flex-row items-center gap-1">
                  {offerItems(offer).map((item) => <HerbSprite key={item.herb} herb={HERB_BY_ID[item.herb]} size={30} />)}
                </div>
                <div className="flex-1 min-w-32 text-sm leading-6">
                  <b>{offerText(offer)}</b>
                  <div className="text-sm leading-6 text-primary-800">奖励 {rewardText(offer.reward)}</div>
                  <div className="text-xs leading-5 text-gray-600">坊市估价 {plan.value} 灵石 · {plan.cost} 当量</div>
                  <div className={`text-xs leading-5 ${plan.after !== null && plan.after < snap.quotaTarget ? 'text-warning-500' : 'text-primary-700'}`}>
                    {plan.after === null ? `还缺 ${plan.missing}` : `已备齐 · 交付后 ${plan.after}/${snap.quotaTarget}`}
                  </div>
                  {offer.extra && <div className="text-xs text-primary-700">相邻种植，同熟可得杂交种</div>}
                </div>
                <Btn variant="secondary" className="w-full sm:w-auto !min-h-11" onClick={() => accept(offer.id)}
                  title="接取不消耗行动力与资源；每月最多接取 1 份，放弃后本月不能再接">接取</Btn>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
