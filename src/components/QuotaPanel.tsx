import { useState } from 'react'
import { currentRealDay } from '../game/clock'
import { commissionUse, convertRate, monthOf, quotaAfterUse, quotaPenalty, quotaPrefills, sellPrice } from '../game/economy'
import { HERBS, MORNING_GIFT, QUOTA_TARGET, REDEEM_COST } from '../game/constants'
import { quotaConverted } from '../game/engine'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { REASON_TEXT } from './reasonText'
import { Btn, ConfirmOverlay, HerbSprite } from './ui'

// 月末定额面板（economy.md §3.3）：按折算值选择整数株，足额才能缴纳；放弃按规则处罚。
// T71 场景化（scenes.md §2.2）：原全屏弹窗改挂大殿场景——由 GameScreen 在 phase === 'quota'
// 时强制渲染于大殿（场景页签同时禁用），阻塞语义不变；结算后回灵田。
export default function QuotaPanel({ today }: { today: number }) {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const setScene = useUiStore((s) => s.setScene)
  const [plan, setPlan] = useState<Partial<Record<string, number>>>({})
  // 非首月不缴有实质处罚（贡献/灵石扣除、连欠没收灵田），误触代价高，先确认再执行
  const [skipDay, setSkipDay] = useState<number | null>(null)
  const month = monthOf(g.day)

  const converted = quotaConverted(plan)
  const [error, setError] = useState<string | null>(null)
  const { standard: autoPlan, reserved, keep, free, total: ownedTotal, freeValue, material, note } = quotaPrefills(g)
  const used = commissionUse(g, plan)
  const marketValue = (choice: typeof plan) => HERBS.reduce((sum, h) => sum + (choice[h.id] ?? 0) * sellPrice(g, h.id), 0)
  const autoConverted = quotaConverted(autoPlan)
  const freeAfter = quotaAfterUse(free, plan)
  // 凌晨四点后的第一次结算会先发晨露。预览只计入即将到账的灵石，取消不发奖也不写档。
  const pendingGift = Math.max(today, skipDay ?? 0) > g.realDay.today
  const penalty = quotaPenalty(pendingGift
    ? { ...g, resources: { ...g.resources, stones: g.resources.stones + MORNING_GIFT.stones } }
    : g)
  const warning = penalty.repeated
    ? `连续两月欠缴，${penalty.land}。${penalty.field ? `赎回需 ${REDEEM_COST} 贡献。` : ''}本次结算后重新计数。`
    : '本月记一次欠缴。下月再欠会收回一块灵田，最后一块保留。'
  const cost = `${pendingGift ? `晨露先到账 ${MORNING_GIFT.stones} 灵石。` : ''}本月不缴，${penalty.debit}。`
  const ok = converted >= QUOTA_TARGET
  const firstMonth = month === 1

  const step = (id: string, d: number) => {
    setError(null)
    const inv = g.inventory[id as keyof typeof g.inventory] ?? 0
    setPlan((p) => ({ ...p, [id]: Math.min(inv, Math.max(0, (p[id] ?? 0) + d)) }))
  }

  const prefill = (choice: typeof plan, title: string, materials?: string) => {
    const total = quotaConverted(choice)
    const selected = HERBS.every(h => (choice[h.id] ?? 0) === (plan[h.id] ?? 0))
    const amount = total === QUOTA_TARGET ? '正好缴足' : total > QUOTA_TARGET ? `多缴 ${total - QUOTA_TARGET} 当量` : `折算 ${total} 当量`
    const items = HERBS.filter(h => choice[h.id]).map(h => `${h.name} ×${choice[h.id]}`).join('、')
    return (
      <Btn variant={selected ? 'primary' : 'secondary'} aria-pressed={selected} className="min-h-11 text-left"
        onClick={() => { setError(null); setPlan(choice) }}>
        {title} · {amount}{selected && <span aria-hidden="true"> ✓</span>}
        <span className="mt-1 block text-xs leading-5">{items} · 市值 {marketValue(choice)} 灵石</span>
        {materials && <span className="block text-xs leading-5">占用{material} {materials}</span>}
      </Btn>
    )
  }

  // 结算（缴或不缴都推进）后回灵田：大殿的月末仪式完成
  const resolve = (pay: boolean) => {
    const result = act({ type: 'QUOTA_RESOLVE', pay, plan })
    if (!result.ok) {
      setSkipDay(null)
      setError(REASON_TEXT[result.reason ?? 'NOT_ELIGIBLE'] ?? '请重新核对缴纳数量')
      return
    }
    setScene('field')
  }

  return (
    <section aria-label={`宗门定额，第 ${month} 月`} className="bg-gray-50/95 rounded-2xl shadow-lg w-full flex flex-col overflow-hidden">
      <div className="px-4 py-4 sm:px-6 sm:py-5 bg-primary-800 text-gray-50">
        <p className="text-xs text-primary-200 tracking-widest">灵植堂 · 月末清点</p>
        <h3 className="mt-1 font-serif text-xl tracking-widest">宗门定额 · 第 {month} 月</h3>
      </div>
        <div className="px-3 py-4 sm:px-6 sm:py-5 overflow-y-auto flex flex-col gap-3 sm:gap-4">
          <div className="bg-gold-pale border border-gold rounded-xl p-4 text-sm text-gold-ink">
            本月需缴 <b>{QUOTA_TARGET} 当量</b> <span className="inline-block text-xs">每株青灵草抵 1 当量</span>
            <div className="text-xs mt-1">库存合计 {ownedTotal} 当量 {ownedTotal < QUOTA_TARGET ? '· 不足' : freeValue < QUOTA_TARGET ? `· 缴足需动用${material}` : '· 足额 ✓'}</div>
            {note && <div className="mt-1 text-xs">{note}</div>}
          </div>

          <div className="flex flex-col gap-2">
            {HERBS.map((h) => g.inventory[h.id] > 0 && (
              <div key={h.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-xl bg-gray-100 px-3 py-2 sm:flex sm:gap-3">
                <HerbSprite herb={h} size={30} />
                <div className="col-span-2 min-w-0 text-sm sm:flex-1">
                  {h.name}
                  <span className="text-xs text-gray-500 ml-1">每株抵 {convertRate(h)} 当量</span>
                  <span className="text-xs text-gray-600 ml-1">持有 {g.inventory[h.id]} 株</span>
                  {free[h.id] < g.inventory[h.id] && <span className="block text-xs text-primary-700 sm:ml-1 sm:inline-block">委托已备 {g.inventory[h.id] - free[h.id]} 株</span>}
                </div>
                <div className="col-span-2 flex items-center gap-1 sm:gap-2">
                  <button disabled={!plan[h.id]} onClick={() => step(h.id, -1)} aria-label={`减少${h.name}缴纳数量`} className="size-11 shrink-0 rounded-lg border border-gray-300 text-gray-600 enabled:hover:bg-gray-150 disabled:opacity-50">−</button>
                  <span className="min-w-6 text-center text-sm font-medium tabular-nums sm:min-w-8">{plan[h.id] ?? 0}</span>
                  <button disabled={plan[h.id] === g.inventory[h.id]} onClick={() => step(h.id, 1)} aria-label={`增加${h.name}缴纳数量`} className="size-11 shrink-0 rounded-lg border border-gray-300 text-gray-600 enabled:hover:bg-gray-150 disabled:opacity-50">＋</button>
                </div>
                <span className="text-right text-xs tabular-nums text-gray-500 sm:w-16">= {(plan[h.id] ?? 0) * convertRate(h)} 当量</span>
              </div>
            ))}
            {HERBS.every((h) => g.inventory[h.id] === 0) && (
              <div className="text-sm text-gray-600 text-center py-4">仓库没有任何灵草，无法缴纳</div>
            )}
          </div>

          {HERBS.some((h) => g.inventory[h.id] > 0) && (
            <>
              <div role="group" aria-label="定额预填" className={keep ? 'grid gap-2 sm:grid-cols-2' : 'grid'}>
                {prefill(autoPlan, '自动预填', reserved)}
                {keep && prefill(keep, `保留${material}`)}
              </div>
              {autoConverted > QUOTA_TARGET && (
                <div className="text-xs text-warning-500">无法刚好缴足，最少超额 {autoConverted - QUOTA_TARGET} 当量，不找零。可手动调整后再确认。</div>
              )}
              {ownedTotal < QUOTA_TARGET && (
                <div className="text-xs text-gray-500">还差 {QUOTA_TARGET - ownedTotal} 当量，本月无法缴足。</div>
              )}
            </>
          )}

          <div className="rounded-xl border border-primary-200 bg-primary-50 px-4 py-3 text-sm text-gray-700">
            已选 <b className={converted === QUOTA_TARGET ? 'text-success-500' : 'text-warning-500'}>{converted}</b> / {QUOTA_TARGET} 当量
            <span className="ml-2 inline-block">{ok ? (converted > QUOTA_TARGET ? `超额 ${converted - QUOTA_TARGET} 当量` : '已足额') : `还差 ${QUOTA_TARGET - converted} 当量`}</span>
          </div>

          {converted > 0 && <div aria-live="polite" className="space-y-1 text-sm leading-5 text-gray-700">
            所选灵草市值 {marketValue(plan)} 灵石 · {ok ? '缴后' : '扣除所选后'}还剩 {ownedTotal - converted} 当量
            {note && <p className="text-gold-ink">{ok ? `扣除预留${material}，缴后` : `留出${material}和所选灵草后`}可用 {freeAfter} 当量。</p>}
            {used && <p className="rounded-lg bg-gold-pale px-2 py-1 text-gold-ink">将用掉委托材料 {used}，交付前补回。</p>}
          </div>}
          {error && <p role="alert" className="text-sm text-error-500">{error}</p>}
          {firstMonth ? (
            <div className="text-xs text-success-500 bg-success-50 border border-success-200 rounded-lg p-3">
              首月为适应期：未缴足不扣作物、不处罚、不计入连续欠缴；按期缴纳仍得贡献 +10
            </div>
          ) : (
            <div className="space-y-1 rounded-xl bg-gray-100 px-3 py-2 text-sm leading-6 text-gray-700">
              <p className="text-primary-800">缴足得 10 贡献，连欠清零。</p>
              <p id="quota-skip-cost">{cost}</p>
              <p id="quota-skip-land" className={penalty.field ? 'rounded-lg bg-gold-pale px-2 py-1 text-gold-ink' : ''}>{warning}</p>
            </div>
          )}
        </div>
        <div className="px-3 sm:px-6 py-4 border-t border-gray-200 flex flex-wrap gap-3 justify-between items-center">
          <span className="text-xs text-gray-600">超额不找零，未选作物留在仓库</span>
          <div className="flex w-full sm:w-auto gap-2 sm:gap-3">
            <Btn
              className="min-h-11 !px-3 sm:!px-4"
              variant="secondary"
              aria-describedby={firstMonth ? undefined : 'quota-skip-cost quota-skip-land'}
              onClick={() => (firstMonth ? resolve(false) : setSkipDay(currentRealDay()))}
            >
              {firstMonth ? '本月不缴（免罚）' : '本月不缴'}
            </Btn>
            <Btn className="min-h-11 flex-1 !px-3 sm:!px-4" disabled={!ok} onClick={() => resolve(true)}>确认缴纳</Btn>
          </div>
        </div>
      {skipDay !== null && (
        <ConfirmOverlay
          title="放弃本月定额"
          body={<div className="space-y-2">
            <p aria-live="polite">{cost}</p>
            <p className={penalty.field ? 'rounded-lg bg-gold-pale px-3 py-2 text-gold-ink' : ''}>{warning}</p>
            {ownedTotal >= QUOTA_TARGET && <p>{freeValue < QUOTA_TARGET ? `缴足需动用${material}，可返回调整。` : used && keep ? `还有保留${material}的缴纳方案。` : '库存足够缴纳，可返回清点。'}</p>}
            {converted > 0 && <p>不缴时，已选的 {converted} 当量仍留在仓库。</p>}
          </div>}
          confirmText="仍不缴纳"
          cancelText="返回清点"
          tone="danger"
          onConfirm={() => {
            // 若点击恰好跨过日切而画面尚未刷新，先展示变动后的扣款，再由玩家决定。
            const now = currentRealDay()
            if (!pendingGift && now > g.realDay.today) setSkipDay(now)
            else resolve(false)
          }}
          onCancel={() => setSkipDay(null)}
        />
      )}
    </section>
  )
}
