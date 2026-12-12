import { useRef } from 'react'
import { effDays, firstMutationRemaining, hybridSeedCount, mutationStories, plantingQi, seasonalMutation } from '../game/farming'
import { FIRST_MUTATION_AT, HERBS, HERB_BY_ID, HERB_ROOTS, HYBRIDS, MUTATIONS, MUTATION_RATE, REALM_NAMES, SEASONS } from '../game/constants'
import { FAIRS, FAIR_ENDING, FAIR_ENDING_TITLE, FAIR_IDS, receivedLetters, REPLY_TOTAL } from '../game/storyLetters'
import { convertRate, sellPrice } from '../game/economy'
import type { Herb } from '../game/types'
import { useGameStore } from '../stores/useGameStore'
import { HerbSprite } from './ui'
import StoryHeading from './StoryHeading'

// 灵植图鉴（herb-codex.md §3.4，T56）：只读收集——按境界分组、三态条目（剪影/详情/变异徽记）。
// T72 场景化（scenes.md §2.2）：弹层改挂洞府「图鉴」页签，逻辑零改动。
// 无操作不改引擎；解锁口径「获得过」（收获/事件/奇遇入账均算），变异为累计徽记
export default function CodexContent() {
  const g = useGameStore((s) => s.game)

  const unlocked = HERBS.filter((h) => g.codex[h.id].unlocked).length
  const mutated = HERBS.filter((h) => g.codex[h.id].mutants > 0).length
  const stories = mutationStories(g).sort((a, b) =>
    Number(g.codex[b.hybrid].unlocked) - Number(g.codex[a.hybrid].unlocked) || a.missing.length - b.missing.length)
  const letters = receivedLetters(g)
  const foundHybrids = HYBRIDS.filter((h) => g.codex[h.id].unlocked).length
  const raisedHybrids = HYBRIDS.filter((h) => g.codex[h.id].harvested > 0).length
  // 按境界分组（ realms 0-8 升序，空组不显示）
  const realms = [...new Set(HERBS.map((h) => h.realm))].sort((a, b) => a - b)
  // 杂交组按境界排在列表最底部，有解锁条目时从计数行一键滚过去，省得每次翻到底
  const hybridRealm = HERBS.find((h) => h.hybrid)?.realm
  const hybridGroupRef = useRef<HTMLDivElement>(null)
  const repliesRef = useRef<HTMLElement>(null)
  const fairsRef = useRef<HTMLElement>(null)
  function showGroup(target: HTMLElement | null) {
    const list = target?.parentElement
    if (!target || !list) return
    // 只在图鉴里翻到目标，尽量保留洞府页签和进度在视野内。
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    target.focus({ preventScroll: true })
    list.scrollIntoView({ block: 'nearest', behavior })
    list.scrollTo({ top: list.scrollTop + target.getBoundingClientRect().top - list.getBoundingClientRect().top, behavior })
  }

  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-2 py-4 sm:px-6 sm:py-5 tabular-nums">
      <div className="border-l-2 border-gold bg-gray-100/70 rounded-r-lg px-3 py-2 text-sm text-gold-ink flex flex-wrap gap-x-2 items-center justify-between">
        <span>收集 <b>{unlocked} / {HERBS.length}</b> 种灵植</span>
        <span className={mutated === 0 ? 'opacity-50' : ''}>✨ {mutated === HERBS.length ? '异株集齐' : '变异'} <b>{mutated} / {HERBS.length}</b> 种</span>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 sm:gap-x-3 text-sm text-gray-600">
        <span>杂交灵植：发现 {foundHybrids}/{HYBRIDS.length} · 已培育 {raisedHybrids}/{HYBRIDS.length}</span>
        {letters.length > 0 && <button type="button" onClick={() => showGroup(repliesRef.current)}
          className="min-h-11 text-sm text-primary-600 underline decoration-primary-400 underline-offset-4 hover:text-primary-800">读回信 {letters.length}/{REPLY_TOTAL}</button>}
        {g.storyFairs.length > 0 && <button type="button" onClick={() => showGroup(fairsRef.current)}
          className="min-h-11 text-sm text-primary-600 underline decoration-primary-400 underline-offset-4 hover:text-primary-800">花会小记 {g.storyFairs.length}/{FAIR_IDS.length}</button>}
        {foundHybrids > 0 && (
          <button type="button" onClick={() => showGroup(hybridGroupRef.current)}
            title="查看杂交灵植和异株故事" className="min-h-11 text-sm text-primary-600 underline decoration-primary-400 underline-offset-4 hover:text-primary-800">查看故事 {stories.filter(item => item.text).length}/{stories.length}</button>
        )}
      </p>
      <div className="flex flex-col gap-4 mt-2 max-h-96 overflow-y-auto pr-1">
        {realms.map((r) => (
          <div key={r} ref={r === hybridRealm ? hybridGroupRef : undefined} tabIndex={r === hybridRealm ? -1 : undefined}>
            <div className="text-xs text-gray-500 tracking-widest mb-1.5">{REALM_NAMES[r]}</div>
            <div className="flex flex-col gap-1.5">
              {r === hybridRealm
                ? stories.map(story => <CodexRow key={story.hybrid} herb={HERB_BY_ID[story.hybrid]} story={story} />)
                : HERBS.filter(h => h.realm === r).map(h => <CodexRow key={h.id} herb={h} />)}
            </div>
          </div>
        ))}
        {letters.length > 0 && (
          <section ref={repliesRef} tabIndex={-1} aria-label="山中回信" className="space-y-3">
            {letters.map(letter => (
              <article key={`${letter.art}-${letter.number}`} className="rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
                <StoryHeading scene={letter} title={`${letter.sender} · 第 ${letter.number} 封回信`} />
                <p className="px-3 pt-3 sm:px-5 font-serif text-base leading-relaxed text-gray-800">{letter.reply}</p>
                <p className="px-3 py-2 sm:px-5 text-right text-sm text-gray-600">《{letter.title}》</p>
              </article>
            ))}
          </section>
        )}
        {g.storyFairs.length > 0 && (
          <section ref={fairsRef} tabIndex={-1} aria-label="花会小记" className="space-y-3">
            {g.storyFairs.length === FAIR_IDS.length && <div className="rounded-xl overflow-hidden border border-gold bg-gray-50">
              <StoryHeading scene="ending" title={FAIR_ENDING_TITLE} />
              <p className="p-3 sm:px-5 font-serif text-base leading-relaxed text-gray-800">{FAIR_ENDING}</p>
            </div>}
            {[...g.storyFairs].reverse().map(id => {
              const fair = FAIRS[id]
              return (
                <article key={id} className="rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
                  <StoryHeading scene={{ fair: id }} title={fair.title} />
                  <p className="px-3 pt-3 sm:px-5 font-serif text-base leading-relaxed text-gray-800">{fair.text}</p>
                  <p className="flex flex-wrap items-center justify-end px-3 py-2 sm:px-5 text-sm text-gray-600">
                    {fair.herbs.map(herb => <HerbSprite key={herb} herb={HERB_BY_ID[herb]} size={32} />)}
                    {fair.herbs.map(h => HERB_BY_ID[h].name).join(' · ')}
                  </p>
                </article>
              )
            })}
          </section>
        )}
      </div>
      <p className="text-sm leading-5 text-gray-600 mt-3">每株有 {MUTATION_RATE * 100}% 概率变异。同种灵植累计收获 {FIRST_MUTATION_AT} 株必出首次变异，灵田异变可提前获得。</p>
      {g.realm >= 9 && mutated < HERBS.length && (
        <p className="mt-1 text-xs leading-5 text-primary-800">已收过的灵草还缺异株时，选适播季在肥沃田换种，收获必出变异。</p>
      )}
    </div>
  )
}

function CodexRow({ herb, story }: { herb: Herb; story?: ReturnType<typeof mutationStories>[number] }) {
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
  const available = g.fields.find(f => seasonalMutation(g, f, herb.id))
  const guaranteed = g.fields.find(f => f.herb === herb.id && f.mutationGuaranteed)
  const seasons = herb.allSeason ? '全季' : SEASONS.filter(s => herb.seasons.includes(s.id)).map(s => s.name).join('、')
  const root = HERB_ROOTS[herb.id]
  const hybrid = HYBRIDS.find((item) => item.id === herb.id)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-gray-100 px-3 py-2">
      <HerbSprite herb={herb} size={34} />
      <div className="flex-1 min-w-0 space-y-1">
        <div className="text-sm font-medium text-gray-800 flex flex-wrap items-center gap-x-2">
          {herb.name}
          {c.mutants > 0 && <span className="text-xs text-gold-ink" title="收获过的变异株累计">✨×{c.mutants}</span>}
          <span className="text-xs text-gray-600">已收 {c.harvested} 株 · 折算 {convertRate(herb)}</span>
        </div>
        <div className="text-xs leading-5 text-gray-600">
          {trait} · 适播 {seasons} · {effDays(herb.id, g.gongfa)} 天 · 现价 {sellPrice(g, herb.id)} 灵石
        </div>
        {root && <div className="text-xs leading-5 text-primary-700">词根 {root.root}（{root.meaning}）· {root.examples}</div>}
        {hybrid && <div className="text-xs leading-5 text-primary-700">相融：{hybrid.parents.map((id) => `${HERB_BY_ID[id].name} ${HERB_ROOTS[id]?.root}（${HERB_ROOTS[id]?.meaning}）`).join(' × ')}{g.realm < 9 ? ' · 筑基后可播种' : ` · 相融得种 ×${hybridSeedCount(g, herb.id)} · 播种 ${plantingQi(g, herb.id)} 灵气`}</div>}
        {remaining === null
          ? <p className="mt-1 text-xs leading-5 text-gold-ink"><b>{variant.name}</b> · {variant.note}</p>
          : guaranteed
            ? <p className="text-xs text-gold-ink">{guaranteed.id} 号田收获必出变异</p>
            : available
              ? <p className="text-xs text-gold-ink">{herb.hybrid && !g.seeds[herb.id] && '先相融取种，'}本季在 {available.id} 号肥沃田播种必出变异</p>
              : <p className="mt-1 text-xs text-gray-600">首株变异 · 最多再收 {remaining} 株</p>}
      </div>
      {story && (
        <div className="basis-full border-t border-gold pt-2 text-xs leading-5 text-gold-ink">
          <b>《{story.title}》</b> · 异株 {story.herbs.length - story.missing.length}/{story.herbs.length}
          {story.text
            ? <>
                <p className="mt-1 font-serif text-sm leading-6 text-gray-800">{story.text}</p>
                <p className="mt-1 text-primary-700">{story.studied ? '已参悟' : g.gongfa >= 5 ? '可到藏经阁的功法页参悟' : '功法 Lv5 后可参悟'} · {story.perk}</p>
              </>
            : <p className="text-gray-700">还缺{story.missing.map(id =>
                g.codex[id].unlocked ? HERB_BY_ID[id].name : `未发现（${REALM_NAMES[HERB_BY_ID[id].realm]}）`).join('、')}</p>}
        </div>
      )}
    </div>
  )
}
