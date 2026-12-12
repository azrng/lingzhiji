import { useEffect, useRef, useState } from 'react'
import { assetUrl } from '../assetUrl'
import { FAIRS, FAIR_ENDING, FAIR_ENDING_TITLE, FAIR_IDS, dewCapacity, fairDetails, fairMissing, letterDetails, letterFunding, REPLY_TOTAL } from '../game/storyLetters'
import { HERB_BY_ID, LETTER_COST, LETTER_QI, MUTATION_STORIES, SCROLL_INSIGHT, SCROLL_PRICE } from '../game/constants'
import { quotaAtRisk, quotaReserve } from '../game/economy'
import { deliveryReminder } from '../game/quotaAdvice'
import { commissionGaps, craneGiftText, fairCropHint, fairGapHint, offerItems, offerPreview, offerText, offerRewardText, snapshot } from '../game/commissions'
import { useGameStore } from '../stores/useGameStore'
import { Btn, ConfirmOverlay, HerbSprite } from './ui'
import StoryHeading, { type StoryScene } from './StoryHeading'

type Receipt = {
  reward: string
  reply?: string
  heading?: string
  scene?: StoryScene
  cost?: number
  balance?: string
  after: number
  revisit?: boolean
  repeat?: boolean
  finale?: boolean
}

type Note = NonNullable<ReturnType<typeof letterDetails> | ReturnType<typeof fairDetails>>

function CommissionNote({ note, cropHint }: { note: Note; cropHint?: string }) {
  return (
    <div className="basis-full grow min-w-0 -mx-3 -mt-3 sm:-mx-4">
      <StoryHeading scene={note} title={note.title} />
      <div className="px-3 sm:px-4 text-sm leading-5 text-gray-700">
        <p className="mt-2 font-serif text-base leading-relaxed text-gray-800">{note.request}</p>
        <p className="mt-2">
          {'price' in note
            ? <>{note.first ? '首场' : note.repeat ? '重办' : '新主题'} <b>{note.price} 灵石</b>{note.balance >= 0 && <span className="inline-block"> · 举办后余 {note.balance}</span>}</>
            : <>送达另付 <b>{note.cost}</b></>}
          <span className="ml-2 inline-block text-primary-600">可跨月</span>
        </p>
        {'price' in note && note.dew === 0 && <p className="text-gold-ink">灵露已满，可先播种催长再举办。</p>}
        {note.missing && <p className="text-error-500">还差 {note.missing}。</p>}
        {'funding' in note && note.funding && <p className="text-primary-700">{cropHint || note.funding}</p>}
      </div>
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
  const hasLetters = g.storyArts.length === MUTATION_STORIES.length
  const title = `灵植堂委托 · 第 ${snap.month} 月`
  const [rewardFlash, setRewardFlash] = useState<Receipt | null>(null)
  const [chosenFair, setChosenFair] = useState('')
  const [confirm, setConfirm] = useState<'deliver' | 'abandon' | null>(null)
  const fairs = snap.offers.filter(o => o.reward.kind === 'dew')
  const selected = fairs.find(o => o.id === chosenFair) ?? fairs[0]

  const receipt = useRef<HTMLDivElement>(null)
  const activeCard = useRef<HTMLDivElement>(null)
  const closed = useRef<HTMLParagraphElement>(null)
  const focusResult = useRef(false)
  useEffect(() => {
    // 接取、交付、放弃都会移除原按钮，窄屏和键盘操作都要跟到实际结果。
    if (!focusResult.current) return
    focusResult.current = false
    const target = activeCard.current ?? receipt.current ?? closed.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'start' })
  }, [snap.active?.id, rewardFlash])

  // 仓库折算合计（本月可缴能力）；交付预览 = 合计 − 目标草折算
  const { total: ownedTotal, note: reserveNote } = quotaReserve(g)
  const active = snap.active
  const activeItems = active ? offerItems(active) : []
  const preview = active ? offerPreview(g, active) : null
  const mail = active && letterDetails(g, active)
  const fair = active && fairDetails(g, active)
  const note = mail ?? fair
  const gaps = commissionGaps(g)
  const funding = mail?.missing ? letterFunding(g)?.hint : ''
  const after = preview?.after ?? null
  const activeShort = after === null || !!note?.missing
  const quotaRisk = after !== null && quotaAtRisk(g.day, ownedTotal, after)
  const quotaGap = after === null ? 0 : snap.quotaTarget - after
  const harvest = quotaGap > 0 && !activeShort ? deliveryReminder(g) : ''
  const shortage = harvest || (quotaGap > 0 ? `月末定额还差 ${quotaGap} 当量。` : '')
  const overflow = mail?.lost ? '可先用些灵气或播种消耗灵露。' : ''
  const carried = !!active && !snap.acceptedThisMonth
  const needsConfirm = !!fair || quotaRisk || !!mail?.lost

  const deliver = () => {
    if (!active || activeShort) return
    const reward = offerRewardText(g, active)
    setConfirm(null)
    if (act({ type: 'COMMISSION_DELIVER' }).ok) {
      focusResult.current = true
      setRewardFlash({
        after,
        scene: fair ? { fair: fair.fair } : mail ? { art: mail.art } : undefined,
        balance: mail?.balance,
        revisit: !!mail && !mail.reply,
        reward,
        heading: fair ? `${fair.repeat ? '故人重逢' : '花会小记'} · ${fair.title}` : mail?.reply ? `${mail.sender}回信` : mail?.title,
        reply: fair?.story ?? mail?.reply,
        repeat: fair?.repeat,
        finale: fair?.finale,
        cost: fair?.price,
      })
    }
  }
  const abandon = () => {
    setConfirm(null)
    if (act({ type: 'COMMISSION_ABANDON' }).ok) focusResult.current = true
  }
  const accept = (id: string) => {
    if (act({ type: 'COMMISSION_ACCEPT', offerId: id }).ok) {
      setRewardFlash(null)
      focusResult.current = true
      setChosenFair('')
    }
  }

  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-2 py-4 sm:px-6 sm:py-5 tabular-nums">
      {hasLetters ? (
        <h3 className="font-serif text-lg sm:text-xl sm:tracking-widest text-primary-800 flex items-center gap-2">
          <img src={assetUrl('icon-commission.webp')} alt="" aria-hidden className="size-9 object-contain" />{title}
        </h3>
      ) : (
        <div className="-mx-2 -mt-4 sm:-mx-6 sm:-mt-5 rounded-t-2xl overflow-hidden">
          <StoryHeading scene="commission" title={title} />
        </div>
      )}
      <div className="flex flex-col gap-3 mt-3">
        {rewardFlash && (
          <div ref={receipt} role="status" tabIndex={-1} className="scroll-m-3 overflow-hidden text-sm text-primary-800 bg-success-50 border border-success-200 rounded-xl px-3 sm:px-4 py-3">
            ✓ {rewardFlash.cost ? `花会圆满 · 花费 ${rewardFlash.cost} 灵石`
              : rewardFlash.revisit ? `${rewardFlash.heading}完成` : '交付成功'}
            {rewardFlash.revisit && <p className="text-sm leading-5">十封回信已收齐，本次不新增回信。</p>}
            {rewardFlash.heading
              ? <p className="mt-1 text-sm leading-5">{rewardFlash.reward}</p>
              : `：${rewardFlash.reward}`}
            {rewardFlash.balance && <p className="text-sm leading-5">{rewardFlash.balance}</p>}
            <p className="text-sm leading-5">交付后定额 {rewardFlash.after}/{snap.quotaTarget} 当量{!snap.acceptedThisMonth && ' · 本月可再接一份'}</p>
            {rewardFlash.reply && rewardFlash.heading && rewardFlash.scene && <div className="-mx-3 sm:-mx-4 -mb-3 mt-3 border-t border-success-200 bg-gray-50">
              <StoryHeading title={rewardFlash.heading} scene={rewardFlash.scene} />
              <p className="px-3 pt-3 sm:px-5 font-serif text-base leading-relaxed text-gray-800">{rewardFlash.reply}</p>
              {rewardFlash.finale && <div className="mt-4 border-t border-gray-200">
                <StoryHeading scene="ending" title={FAIR_ENDING_TITLE} />
                <p className="px-3 pt-3 sm:px-5 font-serif text-base leading-relaxed text-gray-800">{FAIR_ENDING}</p>
              </div>}
              <p className="px-3 py-3 sm:px-5 text-sm leading-5 text-gray-600">{rewardFlash.repeat
                ? '这段重逢记在近期修行手记里。图鉴仍保留初次花会的小记。'
                : '已收录在洞府图鉴，可随时重读。'}</p>
            </div>}
          </div>
        )}

        {/* 定额储备总览：交付委托会因扣库存而降低此值，预览在活跃区细说 */}
        <div className="border-l-2 border-gold bg-gray-100/70 rounded-r-lg px-3 py-2 text-sm text-gold-ink">
          宗门定额储备 <b className="text-base">{ownedTotal} / {snap.quotaTarget}</b> 株当量
          {reserveNote && <div className="mt-1 text-sm">{reserveNote}</div>}
          <div className="text-sm leading-5 mt-1">{carried
            ? '跨月委托交付后，本月还能接一份。放弃会用掉本月名额。'
            : '每月可接一份，交付会消耗储备。放弃后次月才能再接。'}</div>
        </div>

        {hasLetters && <p className="text-sm sm:text-base leading-6 text-primary-700">
          {g.storyReplies.length < REPLY_TOTAL
            ? <b>山中来信 · 回信 {g.storyReplies.length}/{REPLY_TOTAL}</b>
            : <b>山中花会 · 小记 {g.storyFairs.length}/{FAIR_IDS.length} · <span className="inline-block">灵露 {g.letterDew}/{dewCapacity(g)}</span></b>}
          <span className="block mt-1 text-sm leading-5 text-gray-700">{g.storyReplies.length < REPLY_TOTAL
            ? `空田养地，灵气 +${LETTER_QI}。满溢时留作灵露，下次播种催长，最多存 ${LETTER_QI} 滴。`
            : g.storyFairs.length === FAIR_IDS.length
              ? '十则小记已收齐，可在洞府图鉴重读尾声。重办可读重逢故事，举办时扣费。'
              : '两种杂交草可办花会，也可继续回访。筹备免费，占接取当月的名额，举办时扣费。'}</span>
        </p>}

        {active && preview ? (
          <>
            <div ref={activeCard} tabIndex={-1} className="scroll-m-3 flex flex-wrap items-center gap-3 overflow-hidden bg-gray-100 rounded-xl border border-gray-200 p-3 sm:px-4">
              {note && <CommissionNote note={note} cropHint={fair?.missing ? fairCropHint(g) : undefined} />}
              {funding && <p className="basis-full text-sm leading-5 text-primary-700">{funding}</p>}
              <div className="basis-full divide-y divide-gray-200">
                {activeItems.map(item => {
                  const herb = HERB_BY_ID[item.herb]
                  const owned = snap.inventory[item.herb] ?? 0
                  const gap = gaps.find(gap => gap.herb === item.herb)
                  const hint = gap && fairGapHint(g, gap)
                  return (
                    <div key={item.herb} className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-3 text-sm py-1">
                      <HerbSprite herb={herb} size={40} />
                      <b>{herb.name} ×{item.count}</b>
                      <span className="ml-auto text-sm text-gray-700">库存 {owned}
                        {owned < item.count
                          ? <span className="text-error-500"> · 还缺 {item.count - owned}</span>
                          : ` → ${owned - item.count}`}
                      </span>
                      {hint && <p className="basis-full text-sm leading-5 text-primary-700">{hint}</p>}
                    </div>
                  )
                })}
              </div>
              {note ? <div className="basis-full border-t border-gray-200 pt-2 text-sm leading-5 text-primary-800">
                <p>{note.benefit}</p>
                {mail && !mail.reply && <p className="text-gray-700">回访不新增回信。</p>}
                {overflow && <p className="text-gold-ink">{overflow}</p>}
                <p>{craneGiftText(g, active)}</p>
                {fair && <p className="mt-1 text-gray-700">已备的花会材料不会被灵雀或散修取走。</p>}
              </div> : <div className="text-sm leading-5 text-gray-700">
                奖励：{offerRewardText(g, active)}
                {active.extra && <p className="text-primary-700">这两种灵草相邻并同时成熟时，先收任意一株可获得杂交种。</p>}
              </div>}
            </div>

            {/* 交付预览（§4：库存扣减与定额影响主动确认区） */}
            <div className="rounded-xl border border-primary-200 bg-primary-50 px-4 py-3 text-sm text-gray-700">
              {note ? '市值' : '按当前行情可卖'} {preview.value} 灵石 · 折算 {preview.cost} 当量
              {mail?.balance && <p>{mail.balance}</p>}
              {after === null
                ? <div className="text-sm mt-1">材料未齐，补齐后可查看交付后储备。</div>
                : <div>交付后定额储备 <b>{ownedTotal} → {after}</b> 当量</div>}
              {shortage && <p className="mt-1 text-sm leading-5 text-gold-ink">{shortage}<span className="inline-block">可跨月交付。</span></p>}
            </div>

            <div className="flex flex-wrap justify-end gap-3">
              <Btn className="min-h-11" variant="secondary" onClick={() => setConfirm('abandon')} title="放弃不扣库存、不处罚；本月接取资格仍消耗，下月刷新新委托">放弃委托</Btn>
              <Btn className="min-h-11 flex-1 sm:flex-none sm:px-8" onClick={() => needsConfirm ? setConfirm('deliver') : deliver()} disabled={activeShort}
                title={activeShort ? '请查看材料和费用缺口' : '交付后扣除灵草并发放奖励，只结算一次'}>{fair ? '举办花会' : '交付'}</Btn>
            </div>
            {confirm === 'abandon' && (
              <ConfirmOverlay title="放弃委托" tone="danger" confirmText="确认放弃"
                body={<>
                  <p>放弃{note ? `「${note.title}」` : offerText(active)}，不扣材料或费用，也不会获得奖励。</p>
                  <p className="mt-2 font-medium text-gold-ink">{carried
                    ? '交付这份跨月委托还能接新单，放弃会用掉本月名额。'
                    : '放弃后要到下月才能再接。'}</p>
                </>}
                onConfirm={abandon} onCancel={() => setConfirm(null)} />
            )}
            {confirm === 'deliver' && !activeShort && (
              <ConfirmOverlay title={fair ? `举办「${fair.title}」` : '交付确认'}
                body={<div className="space-y-2">
                  <div>
                    <p>使用 <b>{offerText(active)}</b></p>
                    {fair && <p>花费 {fair.price} 灵石，余 {fair.balance} 灵石</p>}
                    {mail && <p className="flex flex-wrap gap-x-3"><span>另付 {mail.cost}</span><span>{mail.balance}</span></p>}
                  </div>
                  <div className="text-primary-800">
                    <p>{note?.benefit ?? offerRewardText(g, active)}</p>
                    {overflow && <p className="text-gold-ink">{overflow}</p>}
                    {fair?.repeat && <p>重办不增加小记。</p>}
                    {fair && !fair.dew && <p>可先播种，再补满灵露。</p>}
                  </div>
                  <div className="border-t border-gray-200 pt-2">
                    <p>定额储备 <b>{ownedTotal} → {after}</b> 当量</p>
                    {shortage && <p className="text-gold-ink">{shortage}<span className="inline-block">可跨月交付。</span></p>}
                  </div>
                </div>}
                confirmText={fair ? '确认举办' : '仍要交付'} onConfirm={deliver} onCancel={() => setConfirm(null)} />
            )}
            {mail?.missingInsight && (
              <div className="text-sm leading-5 text-gray-700">
                <Btn variant="secondary" className="w-full !min-h-11" disabled={mail.scrollGap > 0}
                  onClick={() => act({ type: 'BUY_SCROLL' })}>补买残卷 · {SCROLL_PRICE} 灵石换 {SCROLL_INSIGHT} 心得</Btn>
                <p className="mt-1">{mail.scrollGap > 0 ? `补买并送达还差 ${mail.scrollGap} 灵石。` : `留出送达所需的 ${LETTER_COST.stones} 灵石。`}也可做功课或炼凝神丹积攒心得。</p>
              </div>
            )}
          </>
        ) : snap.acceptedThisMonth ? (
          <p ref={closed} tabIndex={-1} className="text-sm text-gray-600 text-center py-4">本月已接过委托，下月可再接。</p>
        ) : snap.offers.length === 0 ? (
          <p className="text-sm text-gray-600 text-center py-4">本月暂无可接委托 · 下月初刷新</p>
        ) : (
          snap.offers.filter(o => o.reward.kind !== 'dew' || o === selected).map((offer) => {
            const plan = offerPreview(g, offer)
            const event = fairDetails(g, offer)
            const description = event ?? letterDetails(g, offer)
            return (
              <div key={event ? 'fair' : offer.id} className="flex flex-wrap items-center gap-2 sm:gap-3 overflow-hidden bg-gray-100 rounded-xl border border-gray-200 p-3 sm:px-4">
                {event && (
                  <select aria-label="花会主题" value={offer.id} onChange={e => setChosenFair(e.target.value)}
                    className="w-full min-w-0 min-h-11 mb-3 px-2 rounded-lg border border-gray-600 bg-gray-50 text-sm text-gray-800 focus-visible:outline-2 focus-visible:outline-primary-600">
                    {fairs.map(o => {
                      if (o.reward.kind !== 'dew') return null
                      const { fair } = o.reward
                      const missing = fairMissing(g, fair)
                      const repeat = g.storyFairs.includes(fair)
                      const mark = missing ? `缺 ${missing} 株` : '已备齐'
                      return <option key={o.id} value={o.id}>{FAIRS[fair].herbs.map(h => HERB_BY_ID[h].name).join('、')} · {repeat && '重办 '}{mark}</option>
                    })}
                  </select>
                )}
                {description && <CommissionNote note={description} />}
                <div className="flex flex-col sm:flex-row items-center">
                  {offerItems(offer).map((item) => <HerbSprite key={item.herb} herb={HERB_BY_ID[item.herb]} size={40} />)}
                </div>
                <div className="flex-1 min-w-32 text-sm leading-6">
                  <b>{offerText(offer)}</b>
                  {!description && <div className="text-sm leading-6 text-primary-800">奖励 {offerRewardText(g, offer)}</div>}
                  <div className="text-sm leading-5 text-gray-600">坊市估价 {plan.value} 灵石 · <span className="inline-block">{plan.cost} 当量</span></div>
                  <div className={`text-sm leading-5 ${plan.after !== null && plan.after < snap.quotaTarget ? 'text-warning-500' : 'text-primary-700'}`}>
                    {plan.after === null ? `还缺 ${plan.missing}` : `${description ? '灵植已齐' : '已备齐'} · 交付后 ${plan.after}/${snap.quotaTarget}`}
                  </div>
                  {offer.extra && !description && <div className="text-sm text-primary-700">相邻种植，同熟可得杂交种</div>}
                </div>
                {event && plan.missing && <div className="basis-full text-sm leading-5 text-primary-700" aria-live="polite">
                  {commissionGaps(g, offer).map(gap => <p key={gap.herb}>
                    <b>{HERB_BY_ID[gap.herb].name}</b> · {fairGapHint(g, gap)}
                  </p>)}
                </div>}
                {description && <div className="basis-full border-t border-gray-300 pt-2 text-sm leading-5 text-primary-800">
                  <p>{description.benefit}</p>
                  <p>{craneGiftText(g, offer)}</p>
                </div>}
                <Btn variant={event || (description && !selected) ? 'primary' : 'secondary'} className="w-full sm:w-auto sm:px-6 !min-h-11" onClick={() => accept(offer.id)}
                  title="接取不消耗行动力与资源；每月最多接取 1 份，放弃后本月不能再接">{event ? '筹办花会' : description ? '接信' : '接取'}</Btn>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
