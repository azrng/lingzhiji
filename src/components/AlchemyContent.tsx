import { useEffect, useRef, useState } from 'react'
import { assetUrl } from '../assetUrl'
import { brewDays, brewPreview, effectText, materialsText } from '../game/alchemy'
import { herbGap } from '../game/commissions'
import { ELIXIRS, ELIXIR_BY_ID, HERB_BY_ID, QUOTA_TARGET, REALM_NAMES, type ElixirDef } from '../game/constants'
import { dayInMonth, monthOf, quotaProtected, quotaReserve } from '../game/economy'
import type { ElixirId, GameState, HerbId } from '../game/types'
import { useGameStore } from '../stores/useGameStore'
import { REASON_TEXT } from './reasonText'
import { Btn, ConfirmOverlay, HerbSprite } from './ui'

function dueDate(day: number, due: number) {
  return `${monthOf(day) === monthOf(due) ? '本月' : '下月'}第 ${dayInMonth(due)} 天成丹`
}

function shortage(g: GameState, def: ElixirDef) {
  const gaps = []
  if (g.resources.stones < def.stones) gaps.push(`${def.stones - g.resources.stones} 灵石`)
  if (g.resources.qi < def.qi) gaps.push(`${def.qi - g.resources.qi} 灵气`)
  return gaps.length ? `还差 ${gaps.join('、')}` : REASON_TEXT.NO_HERB
}

function reserveText(value: number) {
  const gap = value < QUOTA_TARGET ? `，还差 ${QUOTA_TARGET - value} 当量` : ' 当量'
  return `定额储备 ${value}/${QUOTA_TARGET}${gap}`
}

// 炉位以开炼时锁定的日期为准。新丹方才按当前境界预估天数。
export default function AlchemyContent() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const [pending, setPending] = useState<ElixirId | null>(null)
  const [receipt, setReceipt] = useState('')
  const furnace = useRef<HTMLDivElement>(null)
  const focusFurnace = useRef(false)
  const brewing = g.alchemy.brewing
  const brewDef = brewing && ELIXIR_BY_ID[brewing.recipe]
  const done = brewing !== null && g.day >= brewing.doneDay
  const reserve = quotaReserve(g)
  const recipe = pending && ELIXIR_BY_ID[pending]
  const preview = pending && brewPreview(g, pending)

  // 从列表底部开炉时，原按钮会禁用。把焦点交给炉位，避免玩家看不到开炉结果。
  useEffect(() => {
    if (!focusFurnace.current) return
    focusFurnace.current = false
    furnace.current?.focus({ preventScroll: true })
    furnace.current?.scrollIntoView({ block: 'nearest' })
  }, [brewing?.doneDay, receipt])

  function start(id: ElixirId) {
    setPending(null)
    if (act({ type: 'ALCHEMY_BREW', recipe: id }).ok) {
      setReceipt('')
      focusFurnace.current = true
    }
  }

  function collect() {
    if (brewDef && act({ type: 'ALCHEMY_COLLECT' }).ok) {
      setReceipt(`已服用${brewDef.name} · ${effectText(brewDef)}`)
      focusFurnace.current = true
    }
  }

  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-3 py-4 sm:px-6 sm:py-5 flex flex-col gap-4">
      <div
        ref={furnace}
        tabIndex={-1}
        className={`rounded-xl border px-3 py-3 text-sm flex items-center gap-2 scroll-mt-4 ${
          done ? 'border-gold/50 bg-gold-pale/40' : 'border-gray-200 bg-gray-50'
        }`}
      >
        <img src={assetUrl('icon-alchemy-furnace.webp')} alt="" width={36} height={36}
          className={`flex-none ${done ? 'fx-glow-gold-img' : !brewing ? 'opacity-50 grayscale' : ''}`} />
        <div className="flex-1 text-gray-600" role="status">
          {brewing && brewDef ? (
            <>
              <div className={done ? 'text-gold-ink font-medium' : 'text-gray-800'}>{done ? '丹成' : '炼制中'} · {brewDef.name}</div>
              <div className="mt-1 text-xs">{done ? effectText(brewDef) : `${dueDate(g.day, brewing.doneDay)} · 剩 ${brewing.doneDay - g.day} 天`}</div>
            </>
          ) : (
            <>
              <span>炉位空闲 · 可开新炉</span>
              {receipt && <div className="mt-1 text-xs text-primary-600">{receipt}</div>}
            </>
          )}
        </div>
        {done && <Btn variant="gold" className="sm:min-h-9" onClick={collect}>领取</Btn>}
      </div>

      <p className="text-xs text-gray-600 leading-relaxed">
        <span className="font-medium text-gray-800">{reserveText(reserve.usable)}</span>
        {reserve.total > reserve.usable && (
          <span className="block">库存共 {reserve.total} 当量 · 已留出花材 {reserve.total - reserve.usable} 当量</span>
        )}
        {monthOf(g.day) === 1 && ' · 首月欠缴免罚'}
      </p>

      <div className="flex flex-col gap-2">
        {ELIXIRS.map((def) => {
          const days = brewDays(g, def.id)
          const locked = g.realm < def.realm
          const plan = brewPreview(g, def.id)
          const reason = brewing ? (done ? '请先领取成丹' : '丹炉使用中') : shortage(g, def)
          return (
            <div
              key={def.id}
              role="group"
              aria-label={def.name}
              className={`rounded-xl border px-3 py-3 flex flex-col gap-2 ${locked ? 'border-gray-200 bg-gray-100 opacity-70' : 'border-gray-200 bg-gray-50'}`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <img src={assetUrl(`icon-elixir-${def.id}.webp`)} alt="" width={32} height={32} className="flex-none" />
                <span className="font-medium text-gray-800">{def.name}</span>
                <span className="text-xs rounded-full bg-info-50 text-info-600 px-2 py-0.5">
                  {REALM_NAMES[def.realm]}起
                </span>
                <span className="ml-auto text-xs text-gray-600 tabular-nums">
                  {days} 天{days < def.days && '（已减 1 天）'} → {effectText(def)}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap text-xs text-gray-600">
                {Object.entries(def.herbs).map(([herb, n]) => {
                  const h = HERB_BY_ID[herb as HerbId]
                  const have = g.inventory[h.id]
                  const gap = !locked && have < n && herbGap(g, h.id, n)
                  return (
                    <div key={herb}>
                      <span className="inline-flex items-center gap-1">
                        <HerbSprite herb={h} size={18} />
                        {h.name}×{n}
                        <span className={have >= n ? 'text-success-500' : 'text-error-500'}>（有 {have}{gap && `，缺 ${gap.missing}`}）</span>
                      </span>
                      {gap && gap.expected > 0 && <span className="block pl-5">田中预计 {gap.expected} 株{gap.ready.length > 0 && ` · ${gap.ready.join('、')} 号田已熟`}</span>}
                    </div>
                  )
                })}
                <span className="whitespace-nowrap">{def.stones} 灵石 · {def.qi} 灵气</span>
              </div>
              <div className={`flex flex-wrap items-center justify-end gap-2 ${plan ? 'border-t border-gray-200 pt-2' : ''}`}>
                {locked ? (
                  <span className="text-xs text-gray-400">{REASON_TEXT.REALM_LOCKED}</span>
                ) : (
                  <>
                    <div className="mr-auto text-xs leading-relaxed text-gray-600">
                      {plan ? (
                        <>
                          <div>{dueDate(g.day, g.day + days)}</div>
                          <div className={plan.after < QUOTA_TARGET ? 'text-warning-500' : ''}>开炼后{reserveText(plan.after)}</div>
                          {plan.used && <div className="text-warning-500">将用掉委托材料 {plan.used}</div>}
                          {plan.feeGap > 0 && <div className="text-warning-500">{plan.feeName}费用将差 {plan.feeGap} 灵石</div>}
                          {plan.after === QUOTA_TARGET && <div className="text-warning-500">{quotaProtected(g.day) ? '刚好达标，宗门护仓至月末。' : '刚好达标，留意灵雀偷食，可多留一两株。'}</div>}
                        </>
                      ) : reason}
                    </div>
                    <Btn
                      className="sm:min-h-9"
                      variant={plan ? 'primary' : 'secondary'}
                      disabled={!plan}
                      title={plan ? '开炼后材料与灵石灵气一次性扣除，中途不可撤销' : reason}
                      onClick={() => plan && (plan.confirm ? setPending(def.id) : start(def.id))}
                    >
                      开炼
                    </Btn>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <p className="text-xs text-gray-500 leading-relaxed">
        开炉不消耗行动力，材料一次扣清。丹药领取即服。加速时光会在丹成时停下，跨月不影响炼制。
      </p>
      {recipe && preview && (
        <ConfirmOverlay
          title={`开炼${recipe.name}`}
          body={[
            `消耗${materialsText(recipe)}、${recipe.stones} 灵石、${recipe.qi} 灵气，${dueDate(g.day, g.day + brewDays(g, recipe.id))}。`,
            preview.used && `将用掉委托材料 ${preview.used}。`,
            `${reserve.total > reserve.usable ? '留出花材后，' : ''}${reserveText(preview.after)}。`,
            preview.feeGap > 0 && `余 ${preview.stones} 灵石，${preview.feeName}还差 ${preview.feeGap} 灵石。`,
            '开炉后不可撤销。',
          ].filter(Boolean).join('')}
          confirmText="仍要开炼"
          onConfirm={() => start(recipe.id)}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  )
}
