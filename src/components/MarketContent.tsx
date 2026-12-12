import { useEffect, useRef, useState } from 'react'
import { commissionUse, convertRate, saleSurplus, quotaAfterUse, quotaStock, quotaProtected, scrollUnneeded, eventMultOf, monthOf, seedPrice, sellPrice } from '../game/economy'
import { CHARMS, HERB_BY_ID, HERBS, MARKET_EVENT_BY_ID, MUTATION_STORIES, QUOTA_TARGET, REALM_NAMES, SCROLL_INSIGHT, SCROLL_PRICE, SEED_DISCOUNT_REALM, seasonOf, topRealmHerb } from '../game/constants'
import { wateringAdvice } from '../game/fieldCare'
import { fairDetails, letterFunding } from '../game/storyLetters'
import type { HerbId } from '../game/types'
import { useGameStore } from '../stores/useGameStore'
import { Btn, ConfirmOverlay, HerbSprite, Sprite } from './ui'
import PurchaseButton from './PurchaseButton'
// Sprite 仍用于残卷行；herbVisual 为坊市商品视觉（前 6 草旧图集 + 新草补充图集，无位时 emoji 兜底）
// T71 场景化（scenes.md §2.2）：坊市弹层改挂坊市场景容器（MarketContent），交易逻辑零改动；确认购买仍是弹窗

// 坊市：买（种子/残卷）/ 卖（灵草），0 AP 随时可去（economy.md §3.2）
// 商品图集 4×2 仅前 6 草有位；第 7–15 草走 3×3 补充图集（T65，素材干净直接点亮，登记 roadmap-assets.md）
const GOODS_POS: Partial<Record<HerbId, [number, number]>> = {
  qingling: [0, 0], ninglu: [1, 0], ziyun: [2, 0], chisui: [3, 0], longxue: [0, 1], jiuye: [1, 1],
}
const EXTRA_GOODS_POS: Partial<Record<HerbId, [number, number]>> = {
  yuejian: [0, 0], xuexin: [1, 0], jinling: [2, 0],
  xuanshen: [0, 1], zhuguo: [1, 1], bisui: [2, 1],
  youming: [0, 2], tianxin: [1, 2], zijinhu: [2, 2],
}
const herbVisual = (h: (typeof HERBS)[number], size: number) => {
  const pos = GOODS_POS[h.id]
  if (pos) return <Sprite sheet="market-goods-sheet.webp" cols={4} rows={2} col={pos[0]} row={pos[1]} size={size} />
  const extra = EXTRA_GOODS_POS[h.id]
  if (extra) return <Sprite sheet="market-goods-extra-sheet.webp" cols={3} rows={3} col={extra[0]} row={extra[1]} size={size} />
  return (
    <span
      className="rounded-lg bg-primary-50 border border-primary-100 inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.55) }}
      aria-hidden
    >
      {h.emoji ?? '🌿'}
    </span>
  )
}

export default function MarketContent() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const [tab, setTab] = useState<'buy' | 'sell'>('buy')
  const [confirmSell, setConfirmSell] = useState<{ herb: HerbId; count: number } | null>(null)
  const [sellQty, setSellQty] = useState<Partial<Record<HerbId, number>>>({})
  const { total: inventoryValue, free, freeValue } = quotaStock(g)
  const saleItems = HERBS.filter(h => g.inventory[h.id] > 0)
  const sellTab = useRef<HTMLButtonElement>(null)
  const saleList = useRef<HTMLDivElement>(null)
  const soldOutIndex = useRef<number | null>(null)
  const fair = g.commissions.active && fairDetails(g, g.commissions.active)
  const mail = letterFunding(g)
  const sale = fair?.sale ?? mail?.sale
  const hasEmpty = g.fields.some(f => f.status === 'empty')
  const fundingNeed = fair ? Math.max(0, -fair.balance) : mail ? mail.feeGap || mail.scrollGap : 0
  const fundingGoal = mail?.goal ?? '花会筹款'
  const reserveLabel = fair ? '留花后' : g.commissions.active ? '留料后' : ''
  // 售罄后原按钮随整行卸载。继续浏览下一种灵草，售完最后一行时回到前一行或出售页签。
  useEffect(() => {
    const index = soldOutIndex.current
    if (index === null) return
    soldOutIndex.current = null
    const rows = saleList.current?.querySelectorAll<HTMLElement>('[data-sale-row]')
    const target = rows?.[index] ?? rows?.[index - 1] ?? sellTab.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest' })
  }, [g.inventory])

  function submitSale(herb: HerbId, count: number) {
    const result = act({ type: 'SELL_HERB', herb, count })
    setConfirmSell(null)
    if (!result.ok) return
    if (count === g.inventory[herb]) soldOutIndex.current = saleItems.findIndex(h => h.id === herb)
    setSellQty(s => ({ ...s, [herb]: 1 }))
  }

  // 本月行情条（market-events.md §3.5，T57）：定向草动态解析出具体名称
  const marketEv = g.market.current ? MARKET_EVENT_BY_ID[g.market.current] : null
  const marketTargets = marketEv
    ? marketEv.target === '*' ? '全部灵草'
      : marketEv.target === 'topRealm' ? topRealmHerb(g.realm).name
        : marketEv.target === 'seasonal' ? HERBS.filter((h) => h.allSeason || h.seasons.includes(seasonOf(monthOf(g.day)))).map((h) => h.name).join('、')
          : marketEv.target.map((h) => HERB_BY_ID[h].name).join('、')
    : ''

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl bg-primary-50/95 border border-primary-100 px-4 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="text-sm text-primary-800">持有灵石 <b className="text-lg">{g.resources.stones}</b></div>
        <div className="text-sm text-gray-700">{reserveLabel || '当前'}定额 <b>{freeValue}/{QUOTA_TARGET}</b></div>
        {inventoryValue > freeValue && <span className="basis-full text-xs text-gray-700">
          库存共 {inventoryValue} 当量 · 已留出{fair ? '花材' : '委托材料'} {inventoryValue - freeValue} 当量
        </span>}
        {fair && <p className="basis-full text-xs leading-5 text-primary-800" aria-live="polite">
          <b>「{fair.title}」{fair.missing ? `还差 ${fair.missing}` : '费用已备齐'}</b>
          {fair.sale && ` · 卖${fair.sale.name} ${fair.sale.count} 株可得 ${fair.sale.value} 灵石`}
        </p>}
        {mail && <p className="basis-full text-xs leading-5 text-primary-800" aria-live="polite">
          <b>山中来信 · {mail.feeGap ? `送达还差 ${mail.feeGap} 灵石` : '送达费已备齐'}{mail.insightGap > 0 && ` · 缺 ${mail.insightGap} 心得`}</b>
          {mail.insightGap > 0 && <span className="block">
            {mail.scrollGap ? `补买并送达还差 ${mail.scrollGap} 灵石` : '可补买残卷并留足送达费'}，也可做功课或炼凝神丹。
          </span>}
          {mail.sale && <span className="block">{mail.goal} · 卖{mail.sale.name} {mail.sale.count} 株可得 {mail.sale.value} 灵石</span>}
        </p>}
      </div>
      {marketEv && (
        <div className="text-xs rounded-lg px-3 py-2 border bg-primary-50 border-primary-100 text-primary-800">
          📣 本月行情：{marketEv.name}——{marketEv.desc}，{marketTargets}卖价 ×{marketEv.mult}（15 日预告下月行情）
        </div>
      )}
      <div className="flex gap-2" role="group" aria-label="坊市交易类型">
        {(['buy', 'sell'] as const).map((t) => (
          <button
            key={t}
            ref={t === 'sell' ? sellTab : undefined}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-11 px-5 py-2 rounded-lg text-sm border ${tab === t ? 'bg-primary-500 text-gray-50 border-primary-500' : 'bg-gray-50 text-gray-600 border-gray-300'}`}
          >
            {t === 'buy' ? '购买' : '出售'}
          </button>
        ))}
      </div>

      {tab === 'buy' && (
        <div className="flex flex-col gap-2.5">
          {HERBS.filter((h) => !h.hybrid).map((h) => {
            const price = seedPrice(g, h.id)
            const realm = REALM_NAMES[h.realm]
            let state = g.seeds[h.id] ? '当前可播' : '购后可播'
            if (!hasEmpty) state = '暂无空田'
            if (g.resources.qi < h.qi) state = `还差 ${h.qi - g.resources.qi} 灵气`
            return (
              <div key={h.id} role="group" aria-label={`${h.name}种`} className="flex flex-wrap items-start gap-x-3 gap-y-1 bg-gray-100 rounded-xl px-3 py-3 sm:items-center">
                {herbVisual(h, 48)}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-800">
                    {h.name}种
                    {g.realm >= SEED_DISCOUNT_REALM && <span className="text-xs text-gold-ink ml-1.5">九折</span>}
                    <span className="ml-2 text-xs font-normal text-gray-600">持有 {g.seeds[h.id]}</span>
                  </div>
                  <div className="mt-1 text-xs leading-5 text-gray-600">
                    {price} 灵石 · 播种 {h.qi} 灵气<br />{g.realm < h.realm ? `需${realm}` : `${realm}起 · ${state}`}
                    <div>每株抵 {convertRate(h)} 当量</div>
                  </div>
                </div>
                <PurchaseButton action={{ type: 'BUY_SEED', herb: h.id }} />
              </div>
            )
          })}
          <div role="group" aria-label="功法残卷" className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-gray-100 rounded-xl px-3 py-2.5">
            <Sprite sheet="market-goods-sheet.webp" cols={4} rows={2} col={2} row={1} size={38} />
            <div className="flex-1" title="心得用于功法进阶、参悟故事和山中来信">
              <div className="text-sm font-medium text-gray-800">功法残卷</div>
              <div className="text-xs text-gray-500">{scrollUnneeded(g)
                ? (g.commissions.active?.reward.kind === 'qi' ? '心得已够交付来信' : g.storyArts.length === MUTATION_STORIES.length ? '五篇已参悟，无需再购' : '心得已够参悟余下篇目')
                : `${SCROLL_PRICE} 灵石 · 打开后心得 +${SCROLL_INSIGHT}`}</div>
            </div>
            <PurchaseButton action={{ type: 'BUY_SCROLL' }} />
          </div>
          {/* 珍品架（T64，T61 P0-a 轻量版）：灵石消耗端——策略符箓每日限用一次 */}
          <div className="mt-2 self-start rounded-lg bg-gold-pale px-3 py-1 text-xs tracking-widest text-gold-ink">珍品架</div>
          {(Object.keys(CHARMS) as (keyof typeof CHARMS)[]).map((kind) => {
            const c = CHARMS[kind]
            return (
              <div key={kind} role="group" aria-label={c.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-gold-pale rounded-xl px-3 py-2.5 border border-gold/40">
                <span className="text-2xl select-none" aria-hidden>🧧</span>
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-800">{c.name}</div>
                  <div className="text-xs text-gray-500">{c.price} 灵石 · {c.desc}</div>
                  {kind === 'moisten' && !g.wateredToday && (
                    <div className="mt-1 text-xs leading-5 text-gold-ink empty:hidden">
                      {g.fields.some(f => f.status === 'growing') ? wateringAdvice(g).note : '目前没有生长中的灵植'}
                    </div>
                  )}
                </div>
                <PurchaseButton action={{ type: 'BUY_CHARM', kind }} />
              </div>
            )
          })}
          <p className="text-xs leading-5 text-gray-700 rounded-xl bg-gray-50/95 px-3 py-2">可提前买种。境界未到或购买会动用已备齐的送信费、花会费时，会先请你确认。</p>
        </div>
      )}

      {tab === 'sell' && (
        <div ref={saleList} className="flex flex-col gap-2.5">
          {saleItems.length === 0 && (
            <div className="rounded-xl bg-gray-50/95 text-sm text-gray-700 text-center py-8">暂无灵草可出售 · 去灵田收获吧</div>
          )}
          {saleItems.map((h) => {
            const m = eventMultOf(g, h.id)
            const unit = sellPrice(g, h.id)
            const stock = g.inventory[h.id]
            const q = Math.min(sellQty[h.id] ?? 1, stock)
            const setQ = (n: number) => setSellQty((s) => ({ ...s, [h.id]: Math.max(1, Math.min(stock, n)) }))
            // 留余量时先剔除整份委托已备的材料，再按剩余库存检查定额。
            const rate = convertRate(h)
            const after = quotaAfterUse(free, { [h.id]: q })
            const reservedAfterSale = inventoryValue - rate * q > after
            const suggested = sale?.id === h.id ? sale.count : 0
            const surplus = saleSurplus(free, h.id)
            const remaining = fundingNeed - unit * q
            const used = commissionUse(g, { [h.id]: q })
            const keep = fair ? '留好花材和定额，' : g.commissions.active ? '留好材料和定额，' : '留足定额'
            // 确认前不重置数量：用户取消确认时保留已选步进，避免重新点加
            const sell = () => {
              if (after < QUOTA_TARGET || used) {
                setConfirmSell({ herb: h.id, count: q })
                return
              }
              submitSale(h.id, q)
            }
            return (
              <div key={h.id} role="group" data-sale-row tabIndex={-1} aria-label={`出售${h.name}`} className="flex flex-wrap items-center gap-3 bg-gray-100 rounded-xl px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-primary-700">
                <HerbSprite herb={h} size={38} />
                <div className="flex-1 min-w-40">
                  <div className="text-sm font-medium text-gray-800">{h.name} ×{stock}</div>
                  <div className="text-xs text-gray-500">单价 {unit} 灵石{m !== 1 ? `（行情 ×${m}）` : ''} · 每株 {rate} 当量</div>
                </div>
                <div className="flex basis-full items-center justify-between gap-2 text-xs leading-5 text-primary-800">
                  <span>{freeValue < QUOTA_TARGET
                    ? `${g.commissions.active ? '留出委托已备材料后，' : ''}定额还差 ${QUOTA_TARGET - freeValue} 当量`
                    : `${keep}可卖 ${surplus} 株`}</span>
                  {surplus > 0 && surplus < stock && suggested !== surplus && (
                    <button type="button" aria-label={`${h.name}数量设为余量 ${surplus} 株`}
                      className="min-h-11 shrink-0 rounded-lg border border-primary-300 bg-primary-50 px-3 text-sm" onClick={() => setQ(surplus)}>
                      选余量
                    </button>
                  )}
                </div>
                {suggested > 0 && <button type="button" aria-label={`${h.name}数量设为筹款所需 ${suggested} 株`}
                  className="min-h-11 rounded-lg border border-gold bg-gold-pale px-3 text-sm text-gold-ink"
                  onClick={() => setQ(suggested)}>{fundingGoal} · 选 {suggested} 株</button>}
                {/* 数量步进（T61 P1-b：批量出售不再逐次点「卖 1」）；按钮 44×44、间距 8px，避免移动端误触 */}
                <div className="flex items-center gap-2" role="group" aria-label={`${h.name}出售数量`}>
                  <button aria-label={`减少${h.name}出售数量`} className="!min-h-11 w-11 rounded-lg border border-gray-300 bg-gray-50 text-gray-600 disabled:opacity-40" disabled={q <= 1} onClick={() => setQ(q - 1)}>−</button>
                  <span className="w-8 text-center text-sm font-medium tabular-nums text-gray-800">{q}</span>
                  <button aria-label={`增加${h.name}出售数量`} className="!min-h-11 w-11 rounded-lg border border-gray-300 bg-gray-50 text-gray-600 disabled:opacity-40" disabled={q >= stock} onClick={() => setQ(q + 1)}>＋</button>
                  <button aria-label={`${h.name}数量设为最大`} className="!min-h-11 px-3 rounded-lg border border-gray-300 bg-gray-50 text-xs text-gray-600" onClick={() => setQ(stock)}>最大</button>
                </div>
                <Btn variant="secondary" className="ml-auto min-h-11 !py-1.5" onClick={sell}>出售 ×{q}</Btn>
                <p aria-live="polite" className={`basis-full text-sm ${after < QUOTA_TARGET ? 'text-warning-500' : 'text-primary-800'}`}>
                  可得 {unit * q} 灵石 · {reserveLabel || '售后'}定额 {after}/{QUOTA_TARGET}{after < QUOTA_TARGET && ` · 还差 ${QUOTA_TARGET - after}`}
                  {fundingNeed > 0 && !used && <span className="block text-xs">
                    {fundingGoal} · 售后{remaining > 0 ? `还差 ${remaining} 灵石` : '费用已足'}
                  </span>}
                  {used && <span className="block text-warning-500">将用掉委托材料 {used}</span>}
                  {after === QUOTA_TARGET && <span className="block text-xs leading-5 text-gold-ink">
                    {!quotaProtected(g.day) ? '刚好达标，留意灵雀偷食，可多留一两株。'
                      : reservedAfterSale && !fair ? '留料后刚好达标。护仓只看全仓当量，委托材料仍可能被取走。'
                      : '刚好达标，宗门护仓至月末。'}
                  </span>}
                </p>
              </div>
            )
          })}
          {inventoryValue > 0 && <p className="text-xs text-gray-700 rounded-xl bg-gray-50/95 px-3 py-2">每种灵草的可售量单独估算，成交后会重新计算。</p>}
        </div>
      )}

      {confirmSell && (() => {
        const h = HERB_BY_ID[confirmSell.herb]
        const after = quotaAfterUse(free, { [h.id]: confirmSell.count })
        const used = commissionUse(g, { [h.id]: confirmSell.count })
        return (
          <ConfirmOverlay
            title="出售确认"
            body={[
              `出售 ${h.name} ×${confirmSell.count} 可得 ${sellPrice(g, h.id) * confirmSell.count} 灵石。`,
              used && `将用掉${fair ? '花会' : '委托'}材料 ${used}，交付前需补回。`,
              after === freeValue ? `${reserveLabel}定额储备仍为 ${after} 当量。`
                : `${reserveLabel}定额储备 ${freeValue} → ${after} 当量。`,
              after < QUOTA_TARGET && `${reserveLabel}月末定额还差 ${QUOTA_TARGET - after} 当量。`,
              '确定仍要出售？',
            ].filter(Boolean).join('')}
            confirmText="仍要出售"
            tone="danger"
            onConfirm={() => submitSale(confirmSell.herb, confirmSell.count)}
            onCancel={() => setConfirmSell(null)}
          />
        )
      })()}
    </div>
  )
}
