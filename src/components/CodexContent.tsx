import { useRef } from 'react'
import { firstMutationRemaining, hybridSeedCount, plantingQi } from '../game/farming'
import { FIRST_MUTATION_AT, HERBS, HERB_BY_ID, HERB_ROOTS, HYBRIDS, MUTATIONS, MUTATION_RATE, REALM_NAMES } from '../game/constants'
import { convertRate } from '../game/economy'
import type { Herb } from '../game/types'
import { useGameStore } from '../stores/useGameStore'
import { HerbSprite } from './ui'

// 灵植图鉴（herb-codex.md §3.4，T56）：只读收集——按境界分组、三态条目（剪影/详情/变异徽记）。
// T72 场景化（scenes.md §2.2）：弹层改挂洞府「图鉴」页签，逻辑零改动。
// 无操作不改引擎；解锁口径「获得过」（收获/事件/奇遇入账均算），变异为累计徽记
export default function CodexContent() {
  const g = useGameStore((s) => s.game)

  const unlocked = HERBS.filter((h) => g.codex[h.id].unlocked).length
  const mutated = HERBS.filter((h) => g.codex[h.id].mutants > 0).length
  const foundHybrids = HYBRIDS.filter((h) => g.codex[h.id].unlocked).length
  const raisedHybrids = HYBRIDS.filter((h) => g.codex[h.id].harvested > 0).length
  // 按境界分组（ realms 0-8 升序，空组不显示）
  const realms = [...new Set(HERBS.map((h) => h.realm))].sort((a, b) => a - b)
  // 杂交组按境界排在列表最底部，有解锁条目时从计数行一键滚过去，省得每次翻到底
  const hybridRealm = HERBS.find((h) => h.hybrid)?.realm
  const hybridGroupRef = useRef<HTMLDivElement>(null)

  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-5 py-5 sm:px-6">
      <div className="rounded-xl border border-gold bg-gold-pale px-4 py-3 text-sm text-gold-ink flex flex-wrap gap-x-2 items-center justify-between">
        <span>收集 <b>{unlocked} / {HERBS.length}</b> 种灵植</span>
        <span className={mutated === 0 ? 'opacity-50' : ''}>✨ {mutated === HERBS.length ? '异株集齐' : '变异'} <b>{mutated} / {HERBS.length}</b> 种</span>
      </div>
      <p className="mt-2 flex items-center gap-2 text-xs text-gray-600">
        <span>杂交灵植：发现 {foundHybrids}/{HYBRIDS.length} · 已培育 {raisedHybrids}/{HYBRIDS.length}</span>
        {foundHybrids > 0 && (
          <button type="button" onClick={() => hybridGroupRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
            title="滚动到筑基组的杂交灵植条目" className="min-h-11 text-xs text-primary-700 underline underline-offset-2">查看</button>
        )}
      </p>
      <div className="flex flex-col gap-4 mt-4 max-h-96 overflow-y-auto pr-1">
        {realms.map((r) => (
          <div key={r} ref={r === hybridRealm ? hybridGroupRef : undefined}>
            <div className="text-xs text-gray-500 tracking-widest mb-1.5">{REALM_NAMES[r]}</div>
            <div className="flex flex-col gap-1.5">
              {HERBS.filter((h) => h.realm === r).map((h) => <CodexRow key={h.id} herb={h} />)}
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-600 mt-4">每株有 {MUTATION_RATE * 100}% 概率变异。同种灵植累计收获 {FIRST_MUTATION_AT} 株必出首次变异，灵田异变可提前获得。</p>
    </div>
  )
}

function CodexRow({ herb }: { herb: Herb }) {
  const g = useGameStore((s) => s.game)
  const c = g.codex[herb.id]
  if (!c.unlocked) {
    // 未解锁：剪影 + 名称保密（灰度处理，不造独立素材）
    return (
      <div className="flex items-center gap-3 rounded-xl bg-gray-50 px-3 py-2 opacity-60" title="尚未获得，解锁后查看详情">
        <span className="grayscale"><HerbSprite herb={herb} size={34} /></span>
        <div className="flex-1 text-sm text-gray-400">？？？</div>
        <div className="text-xs text-gray-300">{REALM_NAMES[herb.realm]}</div>
      </div>
    )
  }
  const trait = [
    herb.nitrogen && '固氮', herb.wet && '喜湿', herb.shade && '喜阴', herb.insectWard && '驱虫', herb.deepRoot && '深根', herb.allSeason && '灵韵', herb.id === 'xiaoguang' && '宵光·免阵法回退',
  ].filter(Boolean).join(' / ') || '无特质'
  const remaining = firstMutationRemaining(c)
  const variant = MUTATIONS[herb.id]
  const root = HERB_ROOTS[herb.id]
  const hybrid = HYBRIDS.find((item) => item.id === herb.id)
  return (
    <div className="flex items-center gap-3 rounded-xl bg-gray-100 px-3 py-2">
      <HerbSprite herb={herb} size={34} />
      <div className="flex-1 min-w-0 space-y-1">
        <div className="text-sm font-medium text-gray-800 flex flex-wrap items-center gap-x-2">
          {herb.name}
          {c.mutants > 0 && <span className="text-xs text-gold-ink" title="收获过的变异株累计">✨×{c.mutants}</span>}
          <span className="text-xs text-gray-600">已收 {c.harvested} 株 · 折算 {convertRate(herb)}</span>
        </div>
        <div className="text-xs leading-5 text-gray-600">
          {trait} · {herb.seasons.length === 0 ? '全季' : '适播 ' + herb.seasons.length + ' 季'} · {herb.days} 天 · 卖 {herb.sell} 灵石
        </div>
        {root && <div className="text-xs leading-5 text-primary-700">词根 {root.root}（{root.meaning}）· {root.examples}</div>}
        {hybrid && <div className="text-xs leading-5 text-primary-700">相融：{hybrid.parents.map((id) => `${HERB_BY_ID[id].name} ${HERB_ROOTS[id]?.root}（${HERB_ROOTS[id]?.meaning}）`).join(' × ')}{g.realm < 9 ? ' · 筑基后可播种' : ` · 相融得种 ×${hybridSeedCount(g, herb.id)} · 播种 ${plantingQi(g, herb.id)} 灵气`}</div>}
        {remaining === null
          ? <p className="mt-1 text-xs leading-5 text-gold-ink"><b>{variant.name}</b> · {variant.note}</p>
          : <p className="mt-1 text-xs text-gray-600">首株变异 · 最多再收 {remaining} 株</p>}
      </div>
    </div>
  )
}
