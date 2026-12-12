import { describe, expect, it } from 'vitest'
import { MUTATION_STORIES } from '../constants'
import { applyAction, createInitialState } from '../engine'
import { offerRewardText } from '../commissions'
import { scrollUnneeded } from '../economy'
import { hybridSeedCount, mutationStories, plantEstimate } from '../farming'
import { accelerationPlan, meditatePreview } from '../meditate'
import { canStudyAny, qiCap } from '../progression'
import { applyMigrations, exportCode, importCode, SAVE_VERSION, validate, type SaveData } from '../save'
import type { GameState, StoryArt } from '../types'

function master() {
  const g = createInitialState(1)
  Object.assign(g, { day: 31, realm: 9, cultivation: 2800, gongfa: 5, milestoneShown: true })
  g.tribulation.status = 'done'
  g.resources = { stones: 5000, insight: 250, contribution: 150, qi: 0 }
  for (const entry of Object.values(g.codex)) Object.assign(entry, { unlocked: true, harvested: 20, mutants: 1 })
  return g
}

function study(g: GameState, art: StoryArt) {
  return applyAction(g, { type: 'STUDY_STORY', art })
}

describe('异株参悟', () => {
  it('五篇可任意选择，各扣一次，最后一篇可突破，读档不重放', () => {
    const g = master()
    expect(new Set(MUTATION_STORIES.map(story => story.art)).size).toBe(5)
    for (const { art } of [...MUTATION_STORIES].reverse()) {
      expect(canStudyAny(g)).toBe(true)
      expect(study(g, art).ok).toBe(true)
      const snapshot = structuredClone(g)
      expect(study(g, art).reason).toBe('ALREADY_DONE')
      expect(g).toEqual(snapshot)
    }
    expect(canStudyAny(g)).toBe(false)
    expect(mutationStories(g).every(item => item.studied)).toBe(true)
    expect(g.resources).toEqual({ stones: 0, insight: 0, contribution: 0, qi: 0 })
    expect(g).toMatchObject({ rngState: 1, ap: 3, day: 31, cultivation: 3200 })
    expect(g.log.filter(e => e.title === '突破筑基圆满')).toHaveLength(1)
    expect(importCode(exportCode(g)).state).toEqual(g)
  })

  it('未筑基、未满级、未成篇、月末、未知篇目或任一资源不足时保持原状', () => {
    const fail = (change: (g: GameState) => void, reason: string, art: StoryArt = 'moon') => {
      const g = master()
      change(g)
      const snapshot = structuredClone(g)
      expect(study(g, art).reason).toBe(reason)
      expect(g).toEqual(snapshot)
    }
    fail(g => { g.realm = 8 }, 'NOT_ELIGIBLE')
    fail(g => { g.gongfa = 4 }, 'NOT_ELIGIBLE')
    fail(g => { g.codex.jiuye.mutants = 0 }, 'NOT_ELIGIBLE')
    fail(g => { g.phase = 'quota' }, 'INVALID_TARGET')
    fail(() => {}, 'NOT_ELIGIBLE', 'unknown' as StoryArt)
    fail(g => { g.resources.stones = 999 }, 'NO_STONES')
    fail(g => { g.resources.insight = 49 }, 'NO_INSIGHT')
    fail(g => { g.resources.contribution = 29 }, 'NO_CONTRIBUTION')
    const g = master()
    for (const story of MUTATION_STORIES) g.codex[story.herbs[0]].mutants = 0
    expect(canStudyAny(g)).toBe(false)
  })

  it('夜读仍遵守每日一次、行动力和上限，灵气满时仍可吐纳修炼', () => {
    const g = master()
    study(g, 'night')
    g.ap = 0
    expect(applyAction(g, { type: 'TUNA' }).reason).toBe('NO_AP')
    expect(g.resources.qi).toBe(0)
    g.ap = 3
    expect(applyAction(g, { type: 'TUNA' }).ok).toBe(true)
    expect(applyAction(g, { type: 'TUNA' }).reason).toBe('ALREADY_DONE')
    expect(g.resources.qi).toBe(1)
    expect(g.ap).toBe(2)
    applyAction(g, { type: 'END_DAY' })
    g.resources.qi = qiCap(g.realm)
    expect(applyAction(g, { type: 'TUNA' }).ok).toBe(true)
    expect(g.resources.qi).toBe(qiCap(g.realm))
    expect(g.log.some(l => l.text.includes('夜读（灵气已满）'))).toBe(true)
  })

  it('借月沿用加速零头，预览、实际入账与上限溢出一致', () => {
    const g = master()
    g.day = 58
    g.meditationDays = 2
    expect(meditatePreview(g, 1)?.qiGain).toBe(1)
    study(g, 'moon')
    expect(meditatePreview(g, 1)?.qiGain).toBe(2)
    expect(accelerationPlan(g)).toMatchObject({ days: 1, qiGain: 2, overflow: 0 })
    g.resources.qi = 8
    expect(accelerationPlan(g)).toMatchObject({ days: 1, qiGain: 1, overflow: 1 })
    expect(applyAction(g, { type: 'MEDITATE', days: 1 }).ok).toBe(true)
    expect(g.meditationDays).toBe(0)
    expect(g.resources.qi).toBe(9)
  })

  it('鹤信对旧委托按每种材料返种一次，交付失败和放弃不生效', () => {
    const g = master()
    const offer = { id: 'm2-test', herb: 'qingling', count: 2, extra: { herb: 'ninglu', count: 1 }, reward: { kind: 'seed', herb: 'qingling', amount: 2 } } as const
    g.commissions.active = offer
    study(g, 'crane')
    const before = { ...g.seeds }
    expect(offerRewardText(g, offer)).toContain('鹤信另赠青灵草种子 ×1、凝露花种子 ×1')
    expect(applyAction(g, { type: 'COMMISSION_DELIVER' }).reason).toBe('NO_HERB')
    expect(g.seeds).toEqual(before)
    applyAction(g, { type: 'COMMISSION_ABANDON' })
    expect(g.seeds).toEqual(before)
    g.commissions.active = offer
    g.inventory.qingling = 2
    g.inventory.ninglu = 1
    expect(applyAction(g, { type: 'COMMISSION_DELIVER' }).ok).toBe(true)
    expect(applyAction(g, { type: 'COMMISSION_DELIVER' }).ok).toBe(false)
    expect(g.seeds).toEqual({ ...before, qingling: before.qingling + 3, ninglu: before.ninglu + 1 })
    expect(g.log.some(l => l.text.includes(offerRewardText(g, offer)))).toBe(true)
  })

  it('鹤信只返还杂交草的两种父本，不绕过相融取种', () => {
    const g = master()
    const offer = { id: 'm2-hybrid', herb: 'xuelu', count: 1, reward: { kind: 'stones', amount: 80 } } as const
    g.commissions.active = offer
    g.inventory.xuelu = 1
    study(g, 'crane')
    const before = { ...g.seeds }
    expect(offerRewardText(g, offer)).toContain('鹤信另赠赤髓参种子 ×1、凝露花种子 ×1')
    expect(applyAction(g, { type: 'COMMISSION_DELIVER' }).ok).toBe(true)
    expect(g.seeds).toEqual({ ...before, chisui: before.chisui + 1, ninglu: before.ninglu + 1 })
  })

  it('窗前四季只免反季减产，不重算已种田、不冒充当令或触发换种保底', () => {
    const g = master()
    g.day = 31
    g.resources.qi = 9
    g.seeds.ninglu = 2
    g.codex.ninglu.mutants = 0
    const [old, field] = g.fields
    for (const f of [old, field]) f.fertility = 2
    const before = plantEstimate(g, old, 'ninglu')
    expect(before.season).toBe(-1)
    expect(applyAction(g, { type: 'PLANT', fieldId: old.id, herb: 'ninglu' }).ok).toBe(true)
    expect(study(g, 'seasons').ok).toBe(true)
    const after = plantEstimate(g, field, 'ninglu')
    expect(after).toMatchObject({ season: 0, guaranteed: false, units: before.units + 1 })
    expect(applyAction(g, { type: 'PLANT', fieldId: field.id, herb: 'ninglu' }).ok).toBe(true)
    expect(old.curYield).toBe(before.units)
    expect(field.curYield).toBe(after.units)
    expect(field.mutationGuaranteed).toBeUndefined()
  })

  it('银河渡与筑基后期相叠，相融预览和得种相符，收第二块田不重复送种', () => {
    const g = master()
    study(g, 'river')
    g.fields = [
      { id: 1, status: 'mature', herb: 'tianxin', curYield: 2, progress: 17, fertility: 1 },
      { id: 2, status: 'mature', herb: 'qingling', curYield: 2, progress: 4, fertility: 1 },
    ]
    expect(hybridSeedCount(g, 'tianxi')).toBe(3)
    for (const fieldId of [1, 2]) expect(applyAction(g, { type: 'HARVEST', fieldId }).ok).toBe(true)
    expect(g.seeds.tianxi).toBe(3)
  })

  it('满级时心得够学完余篇就停卖残卷，差一点时仍能买', () => {
    const g = master()
    study(g, 'moon')
    g.resources.insight = 199
    expect(scrollUnneeded(g)).toBe(false)
    expect(applyAction(g, { type: 'BUY_SCROLL' }).ok).toBe(true)
    const before = { ...g.resources }
    expect(scrollUnneeded(g)).toBe(true)
    expect(applyAction(g, { type: 'BUY_SCROLL' }).ok).toBe(false)
    expect(g.resources).toEqual(before)
  })

  it('v18 保留加速余日、已集齐故事和待决机缘，非法参悟进度拒绝读取', () => {
    const g = master()
    g.meditationDays = 2
    g.encounter.pendingChoice = 'youngBeast'
    const old = JSON.parse(JSON.stringify(g))
    delete old.storyArts
    const migrated = applyMigrations({ version: 18, savedAt: 1, game: old } as SaveData)
    expect(migrated).toEqual({ version: SAVE_VERSION, savedAt: 1, game: g })
    expect(validate(migrated.game)).toBeNull()
    for (const storyArts of [null, undefined, 'night', ['bad'], ['night', 'night'], [0], [{}]]) {
      expect(validate({ ...g, storyArts })).toBe('BAD_SHAPE')
    }
    study(g, 'night')
    expect(validate({ ...g, gongfa: 4 })).toBe('BAD_SHAPE')
    expect(validate({ ...g, realm: 8 })).toBe('BAD_SHAPE')
    g.codex.xiaoguang.mutants = 0
    expect(validate(g)).toBe('BAD_SHAPE')
  })
})
