import { useState } from 'react'
import { availableStock, charmUsed, commissionUse, convertRate, saleSurplus, quotaConverted, quotaProtected, scrollUnneeded, eventMultOf, monthOf, seedPrice, sellPrice } from '../game/economy'
import { CHARMS, HERB_BY_ID, HERBS, MARKET_EVENT_BY_ID, MUTATION_STORIES, QUOTA_TARGET, REALM_NAMES, SCROLL_INSIGHT, SCROLL_PRICE, seasonOf, topRealmHerb } from '../game/constants'
import { fairDetails } from '../game/storyLetters'
import type { HerbId } from '../game/types'
import { useGameStore } from '../stores/useGameStore'
import { Btn, ConfirmOverlay, Modal, Sprite } from './ui'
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
  const [confirmLocked, setConfirmLocked] = useState<HerbId | null>(null)
  const [confirmSell, setConfirmSell] = useState<{ herb: HerbId; count: number } | null>(null)
  const [sellQty, setSellQty] = useState<Partial<Record<HerbId, number>>>({})
  const inventoryValue = quotaConverted(g.inventory)
  const free = availableStock(g)
  const freeValue = quotaConverted(free)
  const fair = g.commissions.active && fairDetails(g, g.commissions.active)
  // 筹办中按留下花材后的余量预览。卖到预留的花时不能把那一株从余量里再减一次。
  const quotaAfter = (herb: HerbId, count: number) => {
    const rate = convertRate(HERB_BY_ID[herb])
    return fair ? freeValue - rate * Math.min(count, free[herb]) : inventoryValue - rate * count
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
        <div className="text-sm text-gray-700">定额储备 <b>{inventoryValue}/{QUOTA_TARGET}</b></div>
        {fair && <p className="basis-full text-xs leading-5 text-primary-800" aria-live="polite">
          <b>「{fair.title}」{fair.missing ? `还差 ${fair.missing}` : '费用已备齐'}</b>
          {fair.sale && ` · 卖${fair.sale.name} ${fair.sale.count} 株可得 ${fair.sale.value} 灵石`}
          <span className="block">留出已备花材后，定额储备 {freeValue}/{QUOTA_TARGET} 当量。</span>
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
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`px-5 py-2 rounded-lg text-sm border ${tab === t ? 'bg-primary-500 text-gray-50 border-primary-500' : 'bg-gray-50 text-gray-600 border-gray-300'}`}
          >
            {t === 'buy' ? '购买' : '出售'}
          </button>
        ))}
      </div>

      {tab === 'buy' && (
        <div className="flex flex-col gap-2.5">
          {HERBS.filter((h) => !h.hybrid).map((h) => {
            const price = seedPrice(g, h.id)
            const locked = g.realm < h.realm
            const poor = g.resources.stones < price
            return (
              <div key={h.id}>
                <div className="flex items-start gap-3 bg-gray-100 rounded-xl px-3 py-3 sm:items-center">
                  {herbVisual(h, 48)}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-gray-800">
                      {h.name}种
                      {g.realm >= 5 && <span className="text-xs text-gold-ink ml-1.5">九折</span>}
                      <span className="ml-2 text-xs font-normal text-gray-600">持有 {g.seeds[h.id]}</span>
                    </div>
                    <div className="mt-1 text-xs leading-5 text-gray-600">
                      {price} 灵石 · 播种 {h.qi} 灵气<br />需{REALM_NAMES[h.realm]} · 定额折算 {convertRate(h)}
                    </div>
                  </div>
                  <Btn className="!min-h-11 !px-3" disabled={poor}
                    onClick={() => (locked ? setConfirmLocked(h.id) : act({ type: 'BUY_SEED', herb: h.id }))}>
                    购买
                  </Btn>
                </div>
                {poor && <div className="text-xs text-warning-500 mt-1 ml-2">灵石不足（还差 {price - g.resources.stones}）</div>}
              </div>
            )
          })}
          <div className="flex items-center gap-3 bg-gray-100 rounded-xl px-3 py-2.5">
            <Sprite sheet="market-goods-sheet.webp" cols={4} rows={2} col={2} row={1} size={38} />
            <div className="flex-1" title="心得用于功法进阶、参悟故事和山中来信">
              <div className="text-sm font-medium text-gray-800">功法残卷</div>
              <div className="text-xs text-gray-500">{scrollUnneeded(g)
                ? (g.commissions.active?.reward.kind === 'qi' ? '心得已够交付来信' : g.storyArts.length === MUTATION_STORIES.length ? '五篇已参悟，无需再购' : '心得已够参悟余下篇目')
                : `${SCROLL_PRICE} 灵石 · 打开后心得 +${SCROLL_INSIGHT}`}</div>
            </div>
            <Btn className="!py-1.5" disabled={scrollUnneeded(g) || g.resources.stones < SCROLL_PRICE} onClick={() => act({ type: 'BUY_SCROLL' })}>购买</Btn>
          </div>
          {/* 珍品架（T64，T61 P0-a 轻量版）：灵石消耗端——策略符箓每日限用一次 */}
          <div className="mt-2 text-xs tracking-widest text-gold-ink">— 珍品架 —</div>
          {(Object.keys(CHARMS) as (keyof typeof CHARMS)[]).map((kind) => {
            const c = CHARMS[kind]
            const used = charmUsed(g, kind)
            return (
              <div key={kind} className="flex items-center gap-3 bg-gold-pale rounded-xl px-3 py-2.5 border border-gold/40">
                <span className="text-2xl select-none" aria-hidden>🧧</span>
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-800">{c.name}</div>
                  <div className="text-xs text-gray-500">{c.price} 灵石 · {c.desc}</div>
                </div>
                <Btn className="!py-1.5" disabled={used || g.resources.stones < c.price} onClick={() => act({ type: 'BUY_CHARM', kind })}>
                  {used ? (kind === 'infusion' ? '明日生效' : '今日已浇灌') : '购买'}
                </Btn>
              </div>
            )
          })}
          <p className="text-xs text-gray-600 mt-1">购买未达境界的种子前会确认提示；播种条件另在灵田判断。</p>
        </div>
      )}

      {tab === 'sell' && (
        <div className="flex flex-col gap-2.5">
          {HERBS.filter((h) => g.inventory[h.id] > 0).length === 0 && (
            <div className="text-sm text-gray-600 text-center py-8">暂无灵草可出售 · 去灵田收获吧</div>
          )}
          {HERBS.filter((h) => g.inventory[h.id] > 0).map((h) => {
            const m = eventMultOf(g, h.id)
            const unit = sellPrice(g, h.id)
            const stock = g.inventory[h.id]
            const q = Math.min(sellQty[h.id] ?? 1, stock)
            const setQ = (n: number) => setSellQty((s) => ({ ...s, [h.id]: Math.max(1, Math.min(stock, n)) }))
            // 留余量时先剔除整份委托已备的材料，再按剩余库存检查定额。
            const rate = convertRate(h)
            const after = quotaAfter(h.id, q)
            const suggested = fair?.sale?.id === h.id ? fair.sale.count : 0
            const surplus = saleSurplus(free, h.id)
            const used = commissionUse(g, { [h.id]: q })
            const keep = fair ? '留好花材和定额，' : g.commissions.active ? '留足定额和委托已备材料' : '留足定额'
            // 确认前不重置数量：用户取消确认时保留已选步进，避免重新点加
            const sell = () => {
              if (after < QUOTA_TARGET || (fair && used)) {
                setConfirmSell({ herb: h.id, count: q })
                return
              }
              act({ type: 'SELL_HERB', herb: h.id, count: q })
              setSellQty((s) => ({ ...s, [h.id]: 1 }))
            }
            return (
              <div key={h.id} className="flex flex-wrap items-center gap-3 bg-gray-100 rounded-xl px-3 py-2.5">
                <Sprite sheet="market-goods-sheet.webp" cols={4} rows={2} col={3} row={1} size={38} />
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
                  onClick={() => setQ(suggested)}>花会筹款 · 选 {suggested} 株</button>}
                {/* 数量步进（T61 P1-b：批量出售不再逐次点「卖 1」）；按钮 44×44、间距 8px，避免移动端误触 */}
                <div className="flex items-center gap-2" role="group" aria-label={`${h.name}出售数量`}>
                  <button aria-label={`减少${h.name}出售数量`} className="!min-h-11 w-11 rounded-lg border border-gray-300 bg-gray-50 text-gray-600 disabled:opacity-40" disabled={q <= 1} onClick={() => setQ(q - 1)}>−</button>
                  <span className="w-8 text-center text-sm font-medium tabular-nums text-gray-800">{q}</span>
                  <button aria-label={`增加${h.name}出售数量`} className="!min-h-11 w-11 rounded-lg border border-gray-300 bg-gray-50 text-gray-600 disabled:opacity-40" disabled={q >= stock} onClick={() => setQ(q + 1)}>＋</button>
                  <button aria-label={`${h.name}数量设为最大`} className="!min-h-11 px-3 rounded-lg border border-gray-300 bg-gray-50 text-xs text-gray-600" onClick={() => setQ(stock)}>最大</button>
                </div>
                <Btn variant="secondary" className="ml-auto !py-1.5" onClick={sell}>出售 ×{q}</Btn>
                <p aria-live="polite" className={`basis-full text-sm ${after < QUOTA_TARGET ? 'text-warning-500' : 'text-primary-800'}`}>
                  可得 {unit * q} 灵石 · {fair ? '留花后定额' : '售后定额'} {after}/{QUOTA_TARGET}{after < QUOTA_TARGET && ` · 还差 ${QUOTA_TARGET - after}`}
                  {used && <span className="block text-warning-500">将用掉委托材料 {used}</span>}
                  {after === QUOTA_TARGET && <span className="block text-xs text-warning-500">{quotaProtected(g.day) ? '刚好达标，宗门护仓至月末。' : '刚好达标，留意灵雀偷食，可多留一两株。'}</span>}
                </p>
              </div>
            )
          })}
          {inventoryValue > 0 && <p className="text-xs text-gray-700 rounded-xl bg-gray-50/95 px-3 py-2">每种灵草的可售量单独估算，成交后会重新计算。</p>}
        </div>
      )}

      {confirmLocked && (
        <Modal title="确认购买" onClose={() => setConfirmLocked(null)}>
            <div className="text-sm text-gray-700 leading-relaxed">
              <b>{HERBS.find((h) => h.id === confirmLocked)!.name}种</b>需{REALM_NAMES[HERBS.find((h) => h.id === confirmLocked)!.realm]}才可播种，当前境界无法使用。仍要购买？
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <Btn variant="secondary" onClick={() => setConfirmLocked(null)}>取消</Btn>
              <Btn onClick={() => { act({ type: 'BUY_SEED', herb: confirmLocked }); setConfirmLocked(null) }}>仍要购买</Btn>
            </div>
        </Modal>
      )}

      {confirmSell && (() => {
        const h = HERBS.find((x) => x.id === confirmSell.herb)!
        const after = quotaAfter(h.id, confirmSell.count)
        const used = commissionUse(g, { [h.id]: confirmSell.count })
        return (
          <ConfirmOverlay
            title="出售确认"
            body={[
              `出售 ${h.name} ×${confirmSell.count} 可得 ${sellPrice(g, h.id) * confirmSell.count} 灵石。`,
              used && `将用掉${fair ? '花会' : '委托'}材料 ${used}，交付前需补回。`,
              fair && after === freeValue ? `留花后定额储备仍为 ${after} 当量。`
                : `${fair ? '留花后' : ''}定额储备 ${fair ? freeValue : inventoryValue} → ${after} 当量。`,
              after < QUOTA_TARGET && `月末定额还差 ${QUOTA_TARGET - after} 当量。`,
              '确定仍要出售？',
            ].filter(Boolean).join('')}
            confirmText="仍要出售"
            tone="danger"
            onConfirm={() => { act({ type: 'SELL_HERB', herb: confirmSell.herb, count: confirmSell.count }); setSellQty((s) => ({ ...s, [confirmSell.herb]: 1 })); setConfirmSell(null) }}
            onCancel={() => setConfirmSell(null)}
          />
        )
      })()}
    </div>
  )
}
