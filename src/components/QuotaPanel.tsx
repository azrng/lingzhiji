import { useState } from 'react'
import { commissionUse, convertRate, monthOf, quotaPrefills, quotaReserve, sellPrice } from '../game/economy'
import { QUOTA_TARGET, HERBS } from '../game/constants'
import { quotaConverted } from '../game/engine'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { REASON_TEXT } from './reasonText'
import { Btn, ConfirmOverlay, HerbSprite } from './ui'

// 月末定额面板（economy.md §3.3）：按折算值选择整数株，足额才能缴纳；放弃按规则处罚。
// T71 场景化（scenes.md §2.2）：原全屏弹窗改挂大殿场景——由 GameScreen 在 phase === 'quota'
// 时强制渲染于大殿（场景页签同时禁用），阻塞语义不变；结算后回灵田。
export default function QuotaPanel() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const setScene = useUiStore((s) => s.setScene)
  const [plan, setPlan] = useState<Partial<Record<string, number>>>({})
  // 非首月不缴有实质处罚（贡献/灵石扣除、连欠没收灵田），误触代价高，先确认再执行
  const [confirmSkip, setConfirmSkip] = useState(false)
  const month = monthOf(g.day)

  const converted = quotaConverted(plan)
  const [error, setError] = useState<string | null>(null)
  const { standard: autoPlan, reserved, keep, free } = quotaPrefills(g)
  const used = commissionUse(g, plan)
  const marketValue = (choice: typeof plan) => HERBS.reduce((sum, h) => sum + (choice[h.id] ?? 0) * sellPrice(g, h.id), 0)
  const autoConverted = quotaConverted(autoPlan)
  const { total: ownedTotal, usable, note } = quotaReserve(g)
  // 只扣本次选择中原本可自由使用的部分，避免把动用的花材再扣一次。
  const freeAfter = usable - HERBS.reduce(
    (sum, h) => sum + Math.min(plan[h.id] ?? 0, free[h.id]) * convertRate(h), 0,
  )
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
        {materials && <span className="block text-xs leading-5">占用{note ? '花材' : '委托材料'} {materials}</span>}
      </Btn>
    )
  }

  // 结算（缴或不缴都推进）后回灵田：大殿的月末仪式完成
  const resolve = (pay: boolean) => {
    const result = act({ type: 'QUOTA_RESOLVE', pay, plan })
    if (!result.ok) {
      setConfirmSkip(false)
      setError(REASON_TEXT[result.reason ?? 'NOT_ELIGIBLE'] ?? '请重新核对缴纳数量')
      return
    }
    setScene('field')
  }

  return (
    <section aria-label={`宗门定额，第 ${month} 月`} className="bg-gray-50/95 rounded-2xl shadow-lg w-full flex flex-col overflow-hidden">
      <div className="px-6 py-5 bg-primary-800 text-gray-50">
        <p className="text-xs text-primary-200 tracking-widest">灵植堂 · 月末清点</p>
        <h3 className="mt-1 font-serif text-xl tracking-widest">宗门定额 · 第 {month} 月</h3>
      </div>
        <div className="px-6 py-5 overflow-y-auto flex flex-col gap-4">
          <div className="bg-gold-pale border border-gold rounded-xl p-4 text-sm text-gold-ink">
            本月需缴 <b>{QUOTA_TARGET} 当量</b> <span className="inline-block text-xs">每株青灵草抵 1 当量</span>
            <div className="text-xs mt-1">库存合计 {ownedTotal} 当量 {ownedTotal < QUOTA_TARGET ? '· 不足' : usable < QUOTA_TARGET ? '· 缴足需动用花材' : '· 足额 ✓'}</div>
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
                {keep && prefill(keep, note ? '保留花材' : '保留委托材料')}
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

          {converted > 0 && <div aria-live="polite" className="text-xs leading-5 text-gray-700">
            所选灵草市值 {marketValue(plan)} 灵石 · {ok ? '缴后' : '扣除所选后'}还剩 {ownedTotal - converted} 当量
            {note && <p className="text-gold-ink">{ok ? '扣除预留花材，缴后' : '留出花材和所选灵草后'}可用 {freeAfter} 当量。</p>}
            {used && <p className="text-warning-500">将用掉委托材料 {used}，交付前需补回。</p>}
          </div>}
          {error && <p role="alert" className="text-sm text-error-500">{error}</p>}
          {firstMonth ? (
            <div className="text-xs text-success-500 bg-success-50 border border-success-200 rounded-lg p-3">
              首月为适应期：未缴足不扣作物、不处罚、不计入连续欠缴；按期缴纳仍得贡献 +10
            </div>
          ) : (
            <div className="text-xs text-gray-500 bg-gray-100 rounded-lg p-3">
              缴足：贡献 +10，连续欠缴清零 ｜ 不缴或不足：贡献 −20、灵石 −10；连续两月欠缴将收回 1 块灵田（可花 100 贡献赎回）
            </div>
          )}
        </div>
        <div className="px-6 py-4 border-t border-gray-200 flex flex-wrap gap-3 justify-between items-center">
          <span className="text-xs text-gray-600">超额不找零，未选作物留在仓库</span>
          <div className="flex gap-3">
            <Btn
              variant="secondary"
              onClick={() => (firstMonth ? resolve(false) : setConfirmSkip(true))}
            >
              {firstMonth ? '本月不缴（免罚）' : '本月不缴'}
            </Btn>
            <Btn disabled={!ok} onClick={() => resolve(true)}>确认缴纳</Btn>
          </div>
        </div>
      {confirmSkip && (
        <ConfirmOverlay
          title="放弃本月定额"
          body="放弃缴纳将扣除贡献 20、灵石 10；连续两月欠缴会收回 1 块灵田（可花 100 贡献赎回）。确定不缴吗？"
          confirmText="仍不缴纳"
          cancelText="返回清点"
          tone="danger"
          onConfirm={() => { setConfirmSkip(false); resolve(false) }}
          onCancel={() => setConfirmSkip(false)}
        />
      )}
    </section>
  )
}
