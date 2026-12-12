import { useEffect, useRef, useState } from 'react'
import { assetUrl } from '../assetUrl'
import { letterDetails, REPLY_TOTAL } from '../game/storyLetters'
import { HERB_BY_ID, LETTER_COST, LETTER_QI, MUTATION_STORIES, SCROLL_INSIGHT, SCROLL_PRICE } from '../game/constants'
import { quotaConverted } from '../game/economy'
import { craneGiftText, offerItems, offerPreview, offerText, offerRewardText, snapshot } from '../game/commissions'
import { useGameStore } from '../stores/useGameStore'
import { Btn, HerbSprite } from './ui'

type Letter = NonNullable<ReturnType<typeof letterDetails>>

function LetterNote({ letter }: { letter: Letter }) {
  return (
    <div className="basis-full min-w-0">
      <b className="text-sm text-gold-ink">{letter.title}</b>
      <p className="mt-1 font-serif text-sm leading-6 text-gray-800">{letter.request}</p>
      <p className="mt-2 text-xs leading-5 text-gray-700">送达另付 <b>{letter.cost}</b> · 可跨月</p>
      {letter.missing && <p className="text-xs leading-5 text-error-500">还差 {letter.missing}。</p>}
    </div>
  )
}

// 灵植堂委托（cultivation-commissions.md §3.4/§4）：真实引擎数据（存档 v6），
// 快照由 GameState 派生，动作走 engine dispatch。定额储备 = 仓库折算合计（同 QuotaModal 口径），交付扣库存会降低它。
// T73 场景化（scenes.md §2.2）：弹层改挂藏经阁「委托」页签，逻辑零改动
export default function CommissionContent() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const snap = snapshot(g)
  const [rewardFlash, setRewardFlash] = useState<{ reward: string; reply?: string; sender?: string } | null>(null)

  const receipt = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // 窄屏交付按钮在长卡片底部，成功时让新信完整进入视野。
    if (rewardFlash?.reply) receipt.current?.scrollIntoView({ block: 'nearest' })
  }, [rewardFlash])

  // 仓库折算合计（本月可缴能力）；交付预览 = 合计 − 目标草折算
  const ownedTotal = quotaConverted(g.inventory)
  const active = snap.active
  const activeItems = active ? offerItems(active) : []
  const preview = active ? offerPreview(g, active) : null
  const mail = active && letterDetails(g, active)
  const activeShort = !!preview?.missing || !!mail?.missing

  const deliver = () => {
    // 成功后以接取时的活跃委托展示奖励一次；库存不足被按钮禁用兜底（引擎侧同样校验）
    const reward = offerRewardText(g, active!)
    if (act({ type: 'COMMISSION_DELIVER' }).ok) setRewardFlash({ reward, sender: mail?.sender, reply: mail?.reply })
  }
  const abandon = () => {
    act({ type: 'COMMISSION_ABANDON' })
    setRewardFlash(null)
  }
  const accept = (id: string) => {
    if (act({ type: 'COMMISSION_ACCEPT', offerId: id }).ok) setRewardFlash(null)
  }

  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-5 py-5 sm:px-6">
      <h3 className="font-serif text-base sm:text-lg sm:tracking-widest text-gray-800 flex items-center gap-2"><img src={assetUrl('icon-commission.webp')} alt="" aria-hidden className="w-9 h-9 object-contain" />灵植堂委托 · 第 {snap.month} 月</h3>
      <div className="flex flex-col gap-3 mt-3">
        {rewardFlash && (
          <div ref={receipt} role="status" className="text-sm text-primary-800 bg-success-50 border border-success-200 rounded-xl px-4 py-3">
            ✓ 交付成功{rewardFlash.sender ? <p className="mt-1 text-xs leading-5">{rewardFlash.reward}</p> : `：${rewardFlash.reward} · 本月定额储备已同步更新`}
            {rewardFlash.reply && <div className="mt-2 border-t border-success-200 pt-2">
              <b>{rewardFlash.sender}回信</b>
              <p className="mt-1 font-serif leading-6 text-gray-800">{rewardFlash.reply}</p>
              <p className="mt-1 text-xs">已收录在洞府图鉴，可随时重读。</p>
            </div>}
          </div>
        )}

        {/* 定额储备总览：交付委托会因扣库存而降低此值，预览在活跃区细说 */}
        <div className="bg-gold-pale border border-gold rounded-xl p-4 text-sm text-gold-ink">
          宗门定额储备 <b>{ownedTotal} / {snap.quotaTarget}</b> 株当量
          <div className="text-xs mt-1">每月可接一份，交付会消耗储备。放弃后次月才能再接。</div>
        </div>

        {g.storyArts.length === MUTATION_STORIES.length && <p className="text-sm leading-6 text-gold-ink">
          <b>山中来信 · 回信 {g.storyReplies.length}/{REPLY_TOTAL}</b>
          <span className="block text-xs text-gray-700">{g.storyReplies.length < REPLY_TOTAL
            ? `空田养地，灵气 +${LETTER_QI}。满溢时留作灵露，下次播种催长，最多存 ${LETTER_QI} 滴。`
            : '回信已收齐，可在洞府图鉴重读。回访仍可聚灵养田，灵气满时转为灵露。'}</span>
        </p>}

        {active && preview ? (
          <>
            <div className="flex flex-wrap items-center gap-3 bg-gray-100 rounded-xl px-3 py-3">
              {mail && <LetterNote letter={mail} />}
              <div className="basis-full space-y-1">
                {activeItems.map(item => {
                  const herb = HERB_BY_ID[item.herb]
                  const owned = snap.inventory[item.herb] ?? 0
                  return (
                    <div key={item.herb} className="flex flex-wrap items-center gap-x-2 text-sm">
                      <HerbSprite herb={herb} size={30} />
                      <b>{herb.name} ×{item.count}</b>
                      <span className="ml-auto text-xs text-gray-700">库存 {owned}
                        {owned < item.count && <span className="text-error-500"> · 还缺 {item.count - owned}</span>}
                      </span>
                    </div>
                  )
                })}
              </div>
              {mail ? <div className="basis-full border-t border-gray-200 pt-2 text-xs leading-5 text-primary-800">
                <p>{mail.benefit}</p>
                <p>{craneGiftText(g, active)}</p>
              </div> : <div className="text-xs leading-5 text-gray-700">
                奖励：{offerRewardText(g, active)}
                {active.extra && <p className="text-primary-700">这两种灵草相邻并同时成熟时，先收任意一株可获得杂交种。</p>}
              </div>}
            </div>

            {/* 交付预览（§4：库存扣减与定额影响主动确认区） */}
            <div className="rounded-xl border border-primary-200 bg-primary-50 px-4 py-3 text-sm text-gray-700">
              {mail ? '市值' : '按当前行情可卖'} {preview.value} 灵石 · 折算 {preview.cost} 当量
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
                title={activeShort ? '请查看材料和费用缺口' : '交付后扣除灵草并发放奖励，只结算一次'}>交付</Btn>
            </div>
            {mail?.missingInsight && (
              <div className="text-xs leading-5 text-gray-700">
                <Btn variant="secondary" className="w-full !min-h-11" disabled={mail.scrollGap > 0}
                  onClick={() => act({ type: 'BUY_SCROLL' })}>补买残卷 · {SCROLL_PRICE} 灵石换 {SCROLL_INSIGHT} 心得</Btn>
                <p className="mt-1">{mail.scrollGap > 0 ? `补买并送达还差 ${mail.scrollGap} 灵石。` : `留出送达所需的 ${LETTER_COST.stones} 灵石。`}也可做功课或炼凝神丹积攒心得。</p>
              </div>
            )}
          </>
        ) : snap.acceptedThisMonth ? (
          <p className="text-sm text-gray-500 text-center py-4">本月已接过委托，下月可再接。</p>
        ) : snap.offers.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-4">本月暂无可接委托 · 下月初刷新</p>
        ) : (
          snap.offers.map((offer) => {
            const plan = offerPreview(g, offer)
            const letter = letterDetails(g, offer)
            return (
              <div key={offer.id} className="flex flex-wrap items-center gap-2 sm:gap-3 bg-gray-100 rounded-xl px-3 py-3">
                {letter && <LetterNote letter={letter} />}
                <div className="flex flex-col sm:flex-row items-center gap-1">
                  {offerItems(offer).map((item) => <HerbSprite key={item.herb} herb={HERB_BY_ID[item.herb]} size={30} />)}
                </div>
                <div className="flex-1 min-w-32 text-sm leading-6">
                  <b>{offerText(offer)}</b>
                  {!letter && <div className="text-sm leading-6 text-primary-800">奖励 {offerRewardText(g, offer)}</div>}
                  <div className="text-xs leading-5 text-gray-600">坊市估价 {plan.value} 灵石 · {plan.cost} 当量</div>
                  <div className={`text-xs leading-5 ${plan.after !== null && plan.after < snap.quotaTarget ? 'text-warning-500' : 'text-primary-700'}`}>
                    {plan.after === null ? `还缺 ${plan.missing}` : `${letter ? '灵植已齐' : '已备齐'} · 交付后 ${plan.after}/${snap.quotaTarget}`}
                  </div>
                  {offer.extra && !letter && <div className="text-xs text-primary-700">相邻种植，同熟可得杂交种</div>}
                </div>
                {letter && <div className="basis-full border-t border-gold pt-2 text-xs leading-5 text-primary-800">
                  <p>{letter.benefit}</p>
                  <p>{craneGiftText(g, offer)}</p>
                </div>}
                <Btn variant={letter ? 'primary' : 'secondary'} className="w-full sm:w-auto !min-h-11" onClick={() => accept(offer.id)}
                  title="接取不消耗行动力与资源；每月最多接取 1 份，放弃后本月不能再接">{letter ? '接信' : '接取'}</Btn>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
