import { CSSProperties, ReactNode, useEffect, useRef, useState } from 'react'
import { setHarvestAnchor } from '../fx'
import { assetUrl } from '../assetUrl'
import { FIELD_CAP, HERBS, HERB_BY_ID, REALM_NAMES, REDEEM_COST } from '../game/constants'
import { commissionGaps, fairCropPlan, harvestAdvice, plannedPartners } from '../game/commissions'
import { dewCapacity } from '../game/storyLetters'
import PurchaseButton from './PurchaseButton'
import type { HerbId } from '../game/types'
import { droughtForecast, effDays, fieldEstimate, firstMutationRemaining, hybridForField, hybridPartner, hybridSeedCount, plantEstimate, plantingQi, seasonalMutation, waitingPartner } from '../game/farming'
import { qiSources } from '../game/meditate'
import { REASON_TEXT } from './reasonText'
import { useGameStore } from '../stores/useGameStore'
import { Btn, EXTRA_HERB_ASSETS_READY, HYBRID_ASSETS_READY, HerbSprite, Modal, Sprite } from './ui'

// M3 氛围层萤火（roadmap-assets.md #3）：固定相位数据（百分比定位 + 秒级延时），静态常量避免重渲染跳动
const FIREFLIES = [
  { x: 8, y: 62, delay: 0, dur: 7 },
  { x: 22, y: 34, delay: 1.8, dur: 8.5 },
  { x: 47, y: 58, delay: 0.9, dur: 6.2 },
  { x: 63, y: 28, delay: 2.6, dur: 9 },
  { x: 81, y: 52, delay: 1.2, dur: 7.8 },
  { x: 92, y: 70, delay: 3.4, dur: 6.8 },
]

// 灵田格：空田 / 生长中 / 成熟 / 被收回 四态；空田点击弹出播种弹层
export default function FieldGrid({ today }: { today: number }) {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const [planting, setPlanting] = useState<number | null>(null)
  const hasConfiscated = g.fields.some((field) => field.status === 'confiscated')
  const reclaimReason = hasConfiscated ? '请先赎回被收回的灵田' : g.ap < 2 ? REASON_TEXT.NO_AP : null
  const growing = g.fields.filter((field) => field.status === 'growing').length
  const { collect, waiting, kept, partners } = harvestAdvice(g)

  return (
    <section id="journey-fields" tabIndex={-1} className="field-garden relative rounded-3xl border border-primary-200/80 p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl tracking-widest text-primary-900">我的灵田</h1>
        </div>
        <div className="rounded-full border border-primary-200 bg-gray-50/90 px-2 py-1.5 sm:px-4 text-xs text-primary-800">
          灵田 {g.fields.length} / {FIELD_CAP[g.realm]} · 生长 {growing} · 待收 {collect.length}{kept.length > 0 && ` · 待补种 ${kept.length}`}{waiting.length > 0 && ` · 待相融 ${waiting.length}`}
        </div>
      </div>
      {(g.letterDew > 0 || g.storyFairs.length > 0) && <p className="mb-3 text-sm text-primary-800">
        灵露 {g.letterDew}/{dewCapacity(g)} 滴 · {g.letterDew ? '下次播种时自动催长' : '举办花会可补满'}
      </p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {g.fields.map((f) => (
          <FieldCard key={f.id} fid={f.id} companion={partners.find(p => p.partner === f.id)} onPlant={() => setPlanting(f.id)} />
        ))}
        {g.fields.length < FIELD_CAP[g.realm] && (
          <button
            onClick={() => act({ type: 'RECLAIM_LAND' })}
            disabled={!!reclaimReason}
            title={reclaimReason ?? '开荒 1 块新灵田（2 行动力）'}
            className="min-h-65 rounded-2xl border-2 border-dashed border-primary-300 bg-gray-50/50 text-primary-700 hover:bg-gray-50/80 disabled:cursor-not-allowed flex flex-col items-center justify-center gap-2"
          >
            <span className="text-2xl">＋</span>
            <span className="text-sm">开荒 · 2 行动力</span>
            <span className="text-xs text-gray-600">{reclaimReason ?? `上限 ${FIELD_CAP[g.realm]} 块`}</span>
          </button>
        )}
        {planting !== null && <PlantModal today={today} fid={planting} onClose={() => setPlanting(null)} />}
      </div>
      {/* M3 氛围层（roadmap-assets.md #2/#3）：灵田雾带 + 萤火，纯装饰不拦截交互；雾带 URL 经 CSS 变量注入 */}
      <div className="fx-mist-layer" style={{ '--mist-url': `url(${assetUrl('fx-mist.webp')})` } as CSSProperties} aria-hidden />
      {FIREFLIES.map((f, i) => (
        <img
          key={i}
          src={assetUrl('fx-firefly.webp')}
          alt="" aria-hidden
          className="fx-firefly pointer-events-none absolute h-5 w-5"
          style={{ left: `${f.x}%`, top: `${f.y}%`, animationDelay: `${f.delay}s`, animationDuration: `${f.dur}s` }}
        />
      ))}
    </section>
  )
}

function FieldCard({ fid, companion, onPlant }: {
  fid: number
  companion?: ReturnType<typeof plannedPartners>[number]
  onPlant: () => void
}) {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const f = g.fields.find((x) => x.id === fid)!
  const herb = f.herb ? HERB_BY_ID[f.herb] : null
  const eff = f.herb ? effDays(f.herb, g.gongfa) : 0
  const herbIdx = f.herb ? HERBS.findIndex((h) => h.id === f.herb) : 0
  const hybrid = hybridForField(g.fields, fid)
  const readyHybrid = hybridForField(g.fields, fid, true)
  const waiting = f.status === 'mature' && hybrid && !readyHybrid ? waitingPartner(g, fid) : undefined
  const herbPortrait = herb && (
    <span className="absolute right-3 top-3 overflow-hidden rounded-full border-2 border-gray-50 shadow-md" aria-label={herb.name} role="img">
      <HerbSprite herb={herb} size={52} />
    </span>
  )

  // 成长阶段植株（T40 图集 6 行 × 4 列）：plot 裸土底图 + 透明植株叠加，底部对齐；
  // 成熟态仅植株摇摆（底图静止），swayDelay 供田格间错相；glow = 成熟光晕垫层（roadmap-assets.md #4）
  const growthCrop = (stage: number, swayDelay?: string, glow?: boolean) => (
    <span className="relative inline-flex items-end justify-center">
      {glow && (
        <img src={assetUrl('fx-mature-glow.webp')} alt="" aria-hidden className="fx-mature-glow absolute bottom-0 left-1/2 -translate-x-1/2 w-40 max-w-none" />
      )}
      <Sprite sheet="plot-states-sheet.webp" cols={2} rows={2} col={0} row={0} size={140} />
      {/* 新图集以植株根部对齐，需上移到田土中心；其他图集保留各自现有落点。 */}
      <span
        className={`absolute ${f.herb && herbIdx < 6 ? 'bottom-12' : 'bottom-2'} left-1/2 -translate-x-1/2${swayDelay === undefined ? '' : ' fx-sway'}`}
        style={swayDelay === undefined ? undefined : { animationDelay: `${swayDelay}s` }}
      >
        {/* 生长图集：前 6 草走 4×6 图集；第 7–15 草走 4×9 补充图（T65，EXTRA_HERB_ASSETS_READY 点亮）；
            未点亮时按阶段放大的 emoji 兜底（T56 扩容先例，素材登记 roadmap-assets.md） */}
        {f.herb && herbIdx < 6 ? (
          <Sprite sheet="spirit-herbs-growth-v2.webp" cols={4} rows={6} col={stage} row={herbIdx} size={104} />
        ) : f.herb && herbIdx >= 6 && herbIdx < 15 && EXTRA_HERB_ASSETS_READY ? (
          <Sprite sheet="spirit-herbs-growth-extra-sheet.webp" cols={4} rows={9} col={stage} row={herbIdx - 6} size={104} />
        ) : f.herb && herbIdx >= 15 && HYBRID_ASSETS_READY ? (
          <Sprite sheet="spirit-herbs-growth-hybrid-sheet.webp" cols={4} rows={5} col={stage} row={herbIdx - 15} size={104} />
        ) : (
          <span className="leading-none select-none" style={{ fontSize: 26 + stage * 20 }} aria-hidden>{herb?.emoji ?? '🌿'}</span>
        )}
      </span>
      {/* 变异光效（roadmap-assets.md #17，T65）：灵田异变保底田块的金紫柔光环预告，开关随补充素材一起点亮 */}
      {f.mutationGuaranteed && EXTRA_HERB_ASSETS_READY && (
        <img src={assetUrl('fx-mutation-shimmer.webp')} alt="" aria-hidden className="fx-mutation-shimmer absolute bottom-0 left-1/2 -translate-x-1/2 w-40 max-w-none" />
      )}
    </span>
  )

  let body: ReactNode
  if (f.status === 'empty') {
    body = (
      <button onClick={onPlant} aria-label={`${fid} 号灵田，选择种子`} className="w-full h-full sm:min-h-44 flex sm:flex-col items-center justify-center gap-1 group rounded-xl focus-visible:outline-2 focus-visible:outline-primary-600">
        <Sprite sheet="plot-states-sheet.webp" cols={2} rows={2} col={0} row={0} size={136} />
        <span className="shrink-0 rounded-full border border-primary-200 bg-primary-50 px-2 sm:px-4 py-1.5 text-sm text-primary-700 group-hover:bg-primary-100">＋ 选择种子</span>
      </button>
    )
  } else if (f.status === 'growing') {
    const pct = Math.round((f.progress! / eff) * 100)
    const drought = droughtForecast(g, f)
    // 四阶段切分（T40）：进度 0-24% 发芽 / 25-49% 幼苗 / 50-74% 半成熟 / 75%+ 成熟形
    const stage = Math.min(3, Math.floor((f.progress! / eff) * 4))
    body = (
      <div className="w-full h-full flex flex-col items-center justify-center gap-1.5">
        {herbPortrait}
        {growthCrop(stage)}
        <div className="flex items-center gap-1.5">
          <HerbSprite herb={herb!} size={18} />
          <span className="text-sm font-medium text-gray-800">{herb!.name}</span>
        </div>
        <div className="w-4/5 h-2 bg-gray-200 rounded-full overflow-hidden">
          <div className="h-full bg-herb rounded-full" style={{ width: `${pct}%` }} />
        </div>
        <div className="text-xs text-gray-600">生长 {f.progress}/{eff} 天 · 预计产量 {fieldEstimate(f, g.gongfa)} 株</div>
        {drought && !drought.dueTonight ? (
          <div className="rounded-lg bg-gold-pale px-2 py-1 text-center text-xs leading-5 text-gold-ink">
            缺水 {f.dry} 天 · 今晚再缺水，预计减至 {drought.after} 株
          </div>
        ) : (
          <div className="text-xs text-primary-700">
            {herb?.wet ? '喜湿 · 免缺水减产' : f.halved ? '本茬不会再因缺水减产'
              : g.wateredToday ? '今日已浇灌' : drought?.dueTonight ? `缺水 ${f.dry} 天 · 预计今晚成熟`
              : f.dry ? `缺水 ${f.dry} 天 · 浇灌后清零` : '今日尚未浇灌'}
          </div>
        )}
      </div>
    )
  } else if (f.status === 'mature') {
    body = (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2 relative">
        {herbPortrait}
        {/* 成熟摇摆：仅待收状态，田格间按 id 错相（motion-pack.md §3.3）；植株用 T40 图集成熟列 + 光晕呼吸 */}
        {growthCrop(3, (((fid * 7) % 35) / 10).toFixed(1), true)}
        <div className="text-sm font-medium text-gray-800">{herb!.name} · 成熟</div>
        <div className="text-xs text-gray-500">预计产量 {fieldEstimate(f, g.gongfa)} 株</div>
        <Btn
          // 先记锚点再 dispatch：粒子/飘字定位到这块田（fx.ts，motion-pack.md §3.2）
          onClick={(e) => {
            setHarvestAnchor(e.currentTarget)
            act({ type: 'HARVEST', fieldId: fid })
          }}
          disabled={g.ap < 1}
          variant={waiting || companion ? 'secondary' : 'gold'}
          className="!py-1.5"
        >
          {waiting ? '提前收获，放弃相融' : '收获'} · 1 行动力
        </Btn>
        {g.ap < 1 && <div className="text-xs text-error-500">{REASON_TEXT.NO_AP}</div>}
      </div>
    )
  } else {
    body = (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2">
        <span className="text-3xl">🔒</span>
        <div className="text-sm text-gray-700">灵田被收回</div>
        {f.refundSeed && <div className="text-xs text-gray-600">作物已折为 {HERB_BY_ID[f.refundSeed].name}种退还</div>}
        <Btn variant="secondary" onClick={() => act({ type: 'RECLAIM', fieldId: fid })} disabled={g.resources.contribution < REDEEM_COST} className="!py-1.5">
          赎回 · {REDEEM_COST} 贡献
        </Btn>
        {g.resources.contribution < REDEEM_COST && (
          <div className="text-xs text-error-500">还差 {REDEEM_COST - g.resources.contribution} 贡献，可做功课或缴足定额积攒</div>
        )}
      </div>
    )
  }

  return (
    <div className={`relative bg-gray-50/90 border rounded-2xl shadow-md sm:min-h-60 p-3 flex flex-col hover:shadow-lg transition-shadow ${hybrid ? 'border-gold' : 'border-gray-50'}`}>
      {/* 田属性行（farming-depth.md §3.2/§3.3）：地力点 + 上茬记忆 + 喜阴相生徽章 */}
      <div className="flex flex-wrap items-center gap-y-1 pr-14 text-xs text-gray-600">
        {fid} 号灵田
        <span className="ml-1.5 text-primary-600" title={`地力：${['贫瘠', '常沃', '肥沃'][f.fertility]}`}>
          {'●'.repeat(f.fertility)}{'○'.repeat(2 - f.fertility)}
        </span>
        {f.lastCrop && (
          <span className="ml-1.5 text-gray-600" title={`轮作提示：换种不同灵草可养地（换固氮的青灵草地力 +1）；连作同草地力 −1（青灵草、深根的龙血藤除外）`}>
            上茬 {HERB_BY_ID[f.lastCrop].name}
          </span>
        )}
        {f.status !== 'empty' && f.status !== 'confiscated' && f.shadeBoost && (
          <span className="ml-1.5 rounded-md border border-gold px-1 text-[10px] text-gold-ink fx-glow-gold" title="播种时邻着高秆灵草，本茬已计入产量 +1">相生</span>
        )}
        {f.mutationGuaranteed && <span className="ml-1 text-xs font-medium text-gold-ink">收获必出变异</span>}
        {hybrid && <span className="ml-1 rounded-md border border-gold px-1 text-xs text-gold-ink">{readyHybrid ? '可相融' : '相融待成熟'}</span>}
      </div>
      <div className="flex flex-1 items-center">{body}</div>
      {companion && (
        <p className="mt-2 text-sm text-gold-ink bg-gold-pale rounded-lg py-2 px-2 text-center">
          委托相融 · 可在 {companion.field} 号田补种{HERB_BY_ID[companion.id].name}
        </p>
      )}
      {hybrid && (
        <p className="mt-2 text-xs text-gold-ink bg-gold-pale rounded-lg py-2 px-2 text-center">
          {readyHybrid
            ? `与 ${readyHybrid.partnerId} 号田相融，收获可得${g.codex[readyHybrid.id].unlocked ? HERB_BY_ID[readyHybrid.id].name + '种子' : '新杂交种'} ×${hybridSeedCount(g, readyHybrid.id)}`
            : waiting ? `再等约 ${waiting.days} 天，${waiting.field} 号田成熟后可相融`
              : `与 ${hybrid.partnerId} 号田相邻，等两株成熟再收`}
        </p>
      )}
    </div>
  )
}

// 播种弹层：当前境界可种的灵植照常展示；更高境界的折叠预览（T59 O3——15 草平铺滚动过长）
function PlantModal({ today, fid, onClose }: { today: number; fid: number; onClose: () => void }) {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  // 买种后购买按钮会消失，让键盘操作接着落到同一行。暂时不能播种时也能读到原因。
  const [bought, setBought] = useState<HerbId | null>(null)
  const boughtRow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = boughtRow.current
    if (!row) return
    const plant = row.querySelector<HTMLButtonElement>('button:enabled')
    ;(plant ?? row).focus({ preventScroll: true })
    row.scrollIntoView({ block: 'nearest' })
  }, [bought])
  // 与图鉴一致，尚未发现的杂交种留待收获时揭晓。
  const field = g.fields.find(f => f.id === fid)!
  const visible = HERBS.filter(h => !h.hybrid || g.codex[h.id].unlocked || g.seeds[h.id] > 0)
  const gaps = commissionGaps(g)
  const plan = fairCropPlan(g, field)
  const crop = plan?.kind === 'plant' ? plan : null
  const assigned = gaps.some(({ source }) => source?.kind === 'complete' && source.best.field === fid)
  const parentFor = (id: HerbId) => gaps.find(({ source, parents }) => {
    if (source?.kind === 'complete') {
      if (assigned) return source.best.field === fid && source.best.id === id
      return source.options.some(o => o.field === fid && o.id === id)
    }
    return !assigned && source?.kind === 'start' && source.plots.includes(fid) && parents?.includes(id)
  })
  // 优先补齐委托和本田可以培育的异株，然后再看邻田搭配和现有种子。
  // 只在开弹窗那一刻定序——就地买种后行位置不变，买完直接点同一行的播种
  const [listed] = useState(() => {
    const unlocked = visible.filter((h) => g.realm >= h.realm)
    const rank = (h: (typeof HERBS)[number]) => {
      if (h.hybrid && !g.seeds[h.id]) return 6
      const target = parentFor(h.id)
      if (target?.source?.kind === 'complete' && target.source.alternative) return 1
      const needed = target || gaps.some(item => item.herb === h.id && item.missing > item.expected)
      const pair = hybridPartner(g.fields, fid, h.id)
      if (needed) return pair ? 0 : 1
      if (crop?.herb === h.id) return 1
      if (seasonalMutation(g, field, h.id)) return 2
      if (pair && !gaps.some(item => item.herb === pair.id && item.source?.kind === 'paired')) return 3
      return g.seeds[h.id] ? 4 : 5
    }
    return unlocked.sort((a, b) => rank(a) - rank(b))
  })
  const locked = visible.filter((h) => g.realm < h.realm).sort((a, b) => a.realm - b.realm)
  const needsQi = listed.some(h => plantingQi(g, h.id) > g.resources.qi)
  const renderRow = (h: (typeof HERBS)[number]) => {
    const qi = plantingQi(g, h.id)
    const reason =
      g.realm < h.realm
        ? `需${REALM_NAMES[h.realm]}`
        : g.resources.qi < qi
          ? `灵气不足（${g.resources.qi}/${qi}），还缺 ${qi - g.resources.qi} 点`
          : g.seeds[h.id] < 1
            ? h.hybrid ? '种子库存不足 · 通过相邻灵植相融获得' : '种子库存不足 · 可在下方购买'
            : null
    // 特质与物候（farming-depth.md §3.1/§3.4）：特质名 + 当季播种种窗提示
    const traits = [
      h.nitrogen && '固氮', h.wet && '喜湿', h.shade && '喜阴', h.insectWard && '驱虫', h.deepRoot && '深根', h.allSeason && '灵韵',
    ].filter(Boolean).join(' · ')
    const estimate = plantEstimate(g, field, h.id)
    const gap = gaps.find(item => item.herb === h.id)
    const remaining = firstMutationRemaining(g.codex[h.id])
    const sAdj = estimate.season
    const partner = hybridPartner(g.fields, fid, h.id)
    const target = parentFor(h.id)
    const companion = target?.parents?.find(id => id !== h.id)
    const unlocked = g.realm >= h.realm
    const seasonTag = h.allSeason ? '全季' : sAdj > 0 ? '当令 +1' : sAdj === 0 ? '反季免减产' : '反季 −1'
    return (
      <div key={h.id} role="group" aria-label={`${h.name}播种方案`} tabIndex={-1} ref={bought === h.id ? boughtRow : undefined}>
        <div className="flex flex-wrap items-start gap-2 min-[360px]:gap-3 bg-gray-100 rounded-xl px-2 min-[360px]:px-3 py-3 sm:items-center">
          <HerbSprite herb={h} size={40} />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-medium text-gray-800">{h.name}</span>
              <span
                className={`text-[11px] px-1 rounded ${sAdj === 0 ? 'text-gold-ink border border-gold' : sAdj > 0 ? 'text-success-500 bg-success-50' : 'text-error-500 bg-error-50'}`}
                title={h.allSeason ? '任何季节播种产量不变' : sAdj > 0 ? '当季播种：预计产量 +1 株' : sAdj === 0 ? '窗前四季抵消反季减产' : '反季播种：预计产量 −1 株'}
              >{seasonTag}</span>
              <span className="text-xs text-gray-600">库存 {g.seeds[h.id]}</span>
            </div>
            {traits && (
              <div className="mt-0.5 text-[11px] text-primary-600" title="固氮：轮作换种可 +1 地力 · 喜湿：免疫缺水减产 · 喜阴：邻高秆草产量 +1 · 驱虫：护邻田免产量灾 · 深根：连作不耗地力 · 灵韵：全季适播">
                特质：{traits}
              </div>
            )}
            <div className="mt-1 text-xs leading-5 text-gray-600">
              灵气 {qi}{qi < h.qi && '（已减 1）'} · {estimate.days} 天 · 单价 {estimate.price} 灵石
              {estimate.dew > 0 && <div className="text-primary-700">已计入灵露催长 {estimate.dew} 天 · 余 {g.letterDew - estimate.dew} 滴</div>}
              {unlocked && <div className="font-medium text-primary-800">
                预计 {estimate.yieldCount} 株 · {estimate.net === null ? `市值 ${estimate.value}` : `净收 ${estimate.net}`} 灵石
              </div>}
              {unlocked && gap && <div className="text-primary-800">
                委托还差 {gap.missing} 株{gap.expected > 0 && ` · 田中预计 ${gap.expected} 株`}
              </div>}
              {unlocked && target && <div className="font-medium text-primary-800">
                {target.source?.kind === 'complete' && target.source.alternative ? '备选' : '委托'} · 取{HERB_BY_ID[target.herb].name}种
              </div>}
              {unlocked && estimate.shade > 0 && <div>高秆相生 +1</div>}
              {unlocked && estimate.fertility !== field.fertility && (
                <div className={estimate.fertility > field.fertility ? 'text-primary-800' : 'text-warning-500'}>
                  {estimate.fertility > field.fertility ? '轮作养地' : '连作耗地'} · 收后{['贫瘠', '常沃', '肥沃'][estimate.fertility]}
                </div>
              )}
              {estimate.guaranteed && (!h.hybrid || g.seeds[h.id] > 0) && <div className="font-medium text-gold-ink">应季换种 · 必出变异</div>}
              {unlocked && !estimate.guaranteed && remaining !== null && remaining <= estimate.yieldCount && (
                <div className="text-gold-ink">再收 {remaining} 株必出首次变异</div>
              )}
              {unlocked && companion && !partner && <div className="text-gold-ink">与{HERB_BY_ID[companion].name}相邻相融</div>}
              {unlocked && partner && <div className="text-gold-ink">可与 {partner.partnerId} 号田相融</div>}
            </div>
          </div>
          <Btn onClick={() => { act({ type: 'PLANT', fieldId: fid, herb: h.id }); onClose() }} disabled={!!reason} className="!min-h-11 !px-3">
            播种
          </Btn>
          {crop?.herb === h.id && <div className="basis-full border-t border-gray-200 pt-2 text-xs leading-5 text-gold-ink">
            花会筹款 · 预计卖 {crop.count} 株，{crop.cost ? `扣买种费 ${crop.cost} 灵石后` : '用已有种子'}可筹 {crop.gain} 灵石。已留定额，跨月行情可能变化。
          </div>}
        </div>
        {reason && <div className="text-xs text-warning-500 mt-1 ml-2">{reason}</div>}
        {!h.hybrid && g.realm >= h.realm && g.seeds[h.id] < 1 && (
          <div className="mt-2 ml-2 flex flex-wrap items-center gap-2">
            <PurchaseButton action={{ type: 'BUY_SEED', herb: h.id }} onSeedBought={() => setBought(h.id)} />
          </div>
        )}
      </div>
    )
  }
  return (
    <Modal title={`${fid} 号田 · 播种`} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-xs text-gray-600">
          {['贫瘠', '常沃', '肥沃'][field.fertility]} · 净收按现价扣除一颗种子成本，未计随机增减。
        </p>
        {g.letterDew > 0 && <p className="text-xs leading-5 text-primary-800">灵露 {g.letterDew} 滴，每滴催长一天。至少留一天成熟，剩余灵露保留。</p>}
        {g.realm >= 9 && listed.some(h => !g.codex[h.id].mutants) && (
          <p className="text-xs leading-5 text-primary-800">
            {field.fertility === 2
              ? '已收过但还没出异株的灵草，在肥沃田应季换种，这茬必出变异。'
              : '上茬收获后，换种青灵草或月见蔓可养地。肥沃后可应季换种培育异株。'}
          </p>
        )}
        {needsQi && (
          <p className="rounded-lg bg-primary-50 px-3 py-2 text-xs leading-5 text-primary-800">
            补充灵气 · {qiSources(g, today)}
          </p>
        )}
        {listed.map(renderRow)}
        {locked.length > 0 && (
          <details className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5">
            <summary className="cursor-pointer select-none text-sm text-gray-600">
              更高境界灵植 {locked.length} 种 · 最低需{REALM_NAMES[locked[0].realm]}（点开预览）
            </summary>
            <div className="flex flex-col gap-3 mt-3">{locked.map(renderRow)}</div>
          </details>
        )}
        <p className="text-xs text-gray-500 mt-1">播种不消耗行动力；条件不足时不会消耗种子与灵气。</p>
      </div>
    </Modal>
  )
}
