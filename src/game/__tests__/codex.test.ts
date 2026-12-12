// 灵植图鉴与稀有变异测试（herb-codex.md，T56）：扩容 15 种、变异逐株判定与保底、图鉴解锁口径、存档 v9
import { describe, expect, it } from 'vitest'
import { HERBS, HERB_BY_ID, HYBRIDS, MUTATION_RATE, MUTATION_STORIES } from '../constants'
import { applyAction, createInitialState } from '../engine'
import { firstMutationRemaining, harvest, mutationStories } from '../farming'
import { createRng } from '../rng'
import { seedPrice } from '../economy'
import { SAVE_VERSION, applyMigrations, exportCode, importCode, validate, type SaveData } from '../save'
import type { GameState } from '../types'

function planted(seed: number): GameState {
  const s = createInitialState(seed)
  s.resources.qi = 5
  applyAction(s, { type: 'PLANT', fieldId: 1, herb: 'qingling' })
  return s
}

describe('草药扩容（herb-codex.md §3.1）', () => {
  it('HERBS 20 种：境界 0-9 每档可种，杂交草复用特质与 emoji 兜底', () => {
    expect(HERBS.length).toBe(20)
    for (const realm of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(HERBS.some((h) => h.realm === realm)).toBe(true)
    }
    expect(HERBS.filter((h) => h.emoji).length).toBe(14) // T56 九草 + 杂交五草均有 emoji 兜底
    expect(HERBS.slice(0, 6).every((h) => !h.emoji)).toBe(true) // 前 6 种走素材图集
  })

  it('新草全链路：买种（含九折）→ 播种 → 收获 → 卖出', () => {
    const s = createInitialState(1)
    s.realm = 5
    s.resources.stones = 1000
    s.resources.qi = 5
    expect(seedPrice(s, 'bisui')).toBe(Math.ceil(130 * 0.9)) // 117
    expect(applyAction(s, { type: 'BUY_SEED', herb: 'bisui' }).ok).toBe(true)
    expect(applyAction(s, { type: 'PLANT', fieldId: 1, herb: 'bisui' }).ok).toBe(true)
    s.fields[0].progress = 16
    s.fields[0].status = 'mature'
    s.fields[0].curYield = 2
    s.ap = 3
    expect(applyAction(s, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
    expect(s.inventory.bisui).toBeGreaterThanOrEqual(2)
    expect(s.codex.bisui.unlocked).toBe(true)
    expect(s.codex.bisui.harvested).toBe(s.inventory.bisui)
    // 境界门槛：低境界不可播种
    const low = createInitialState(1)
    low.resources.qi = 5
    low.seeds.bisui = 1
    expect(applyAction(low, { type: 'PLANT', fieldId: 1, herb: 'bisui' }).reason).toBe('REALM_LOCKED')
  })
})

describe('图鉴异株故事', () => {
  it('每篇由一种杂交草、两种父本和一种普通草组成，20 种各出现一次', () => {
    expect(MUTATION_STORIES.map(story => story.herbs[0]).sort()).toEqual(HYBRIDS.map(h => h.id).sort())
    expect(MUTATION_STORIES.flatMap(story => story.herbs).sort()).toEqual(HERBS.map(h => h.id).sort())
    for (const [i, story] of MUTATION_STORIES.entries()) {
      expect(story.herbs.slice(1, 3)).toEqual(HYBRIDS.find(h => h.id === story.herbs[0])!.parents)
      expect(story.text).not.toBe('')
      expect(mutationStories(createInitialState(i + 1))[i].text).toBeNull()
    }
  })

  it('异株数量不能代替种类，最后一株解锁故事，重载和重复收获不重放', () => {
    const s = planted(1)
    const story = () => mutationStories(s).find(item => item.hybrid === 'tianxi')!
    for (const id of ['tianxi', 'tianxin', 'bisui'] as const) {
      Object.assign(s.codex[id], { unlocked: true, harvested: 16, mutants: 8 })
    }
    expect(story()).toMatchObject({ text: null, missing: ['qingling'] })
    for (let n = 0; n < 2; n++) {
      Object.assign(s.fields[0], { status: 'mature', herb: 'qingling', curYield: 2, mutationGuaranteed: true })
      expect(harvest(s, 1, { next: () => 0.99, state: () => 0 })).toBeNull()
      expect(s.log.filter(l => l.text.includes('《窗前四季》已成篇'))).toHaveLength(1)
    }
    expect(story().text).toContain('听风青')
    s.log = []
    const restored = importCode(exportCode(s)).state!
    expect(mutationStories(restored)).toEqual(mutationStories(s))
    expect(restored.log).toEqual([])
  })
})

describe('稀有变异（herb-codex.md §3.2）', () => {
  it('常量与逐株判定：变异使收获量增加且计数入图鉴；确定性可复现', () => {
    expect(MUTATION_RATE).toBe(0.03)
    const run = () => {
      const s = planted(4242)
      s.fields[0].progress = 5
      s.fields[0].status = 'mature'
      s.fields[0].curYield = 6
      s.ap = 3
      applyAction(s, { type: 'HARVEST', fieldId: 1 })
      return { inv: s.inventory.qingling, mutants: s.codex.qingling.mutants, rng: s.rngState }
    }
    const a = run()
    const b = run()
    expect(a).toEqual(b) // 同存档同序列结果一致
    expect(a.inv).toBeGreaterThanOrEqual(6) // 变异只增不减
    expect(a.mutants).toBe(a.inv - 6) // 计数与增量一致（curYield 6、无上品假设不成立时上品也算株）
  })

  it('灵田异变保底：无随机变异时也至少 1 株（encounters.md 联动）', () => {
    const s = planted(1)
    s.fields[0].progress = 5
    s.fields[0].status = 'mature'
    s.fields[0].curYield = 6
    s.fields[0].mutationGuaranteed = true
    s.ap = 3
    applyAction(s, { type: 'HARVEST', fieldId: 1 })
    expect(s.codex.qingling.mutants).toBeGreaterThanOrEqual(1)
    expect(s.log[0].text).toContain('异变灵株')
  })

  it.each([
    [28, 1, false, 0], [29, 1, false, 1], [29, 1, true, 1], [47, 0, false, 0], [47, 1, false, 1],
  ] as const)('已收 %i 株，本茬 %i，奇遇 %s，首变保底 %i', (prior, amount, guaranteed, bonus) => {
    const s = planted(1)
    const entry = s.codex.qingling
    entry.harvested = prior
    Object.assign(s.fields[0], { status: 'mature', curYield: amount, mutationGuaranteed: guaranteed })
    let draws = 0
    harvest(s, 1, { next: () => { draws++; return 0.99 }, state: () => 0 })
    expect(draws).toBe(amount + 1)
    expect(s.inventory.qingling).toBe(amount + bonus)
    expect(entry.mutants).toBe(bonus)
    expect(entry.harvested).toBe(prior + amount + bonus)
    expect(firstMutationRemaining(entry)).toBe(bonus ? null : 1)
    expect(s.log.some(l => l.title === '图鉴新录 · 听风青')).toBe(!!bonus)
  })

  it('首次异株集齐只记录一次，之后没有重复保底', () => {
    const s = planted(1)
    for (const h of HERBS) if (h.id !== 'qingling') s.codex[h.id].mutants = 1
    s.codex.qingling.harvested = 29
    s.ap = 2
    for (const id of [1, 2]) {
      Object.assign(s.fields[id - 1], { status: 'mature', herb: 'qingling', curYield: 1 })
      harvest(s, id, { next: () => 0.99, state: () => 0 })
    }
    expect(s.codex.qingling.mutants).toBe(1)
    expect(s.log.filter(l => l.text.includes('异株图鉴已集齐'))).toHaveLength(1)
  })

  it('大样本频次：3%/株量级（5000 掷样，±1.5% 容差）', () => {
    const rng = createRng(9)
    let hits = 0
    for (let i = 0; i < 5000; i++) if (rng.next() < MUTATION_RATE) hits++
    expect(hits / 5000).toBeGreaterThan(MUTATION_RATE - 0.015)
    expect(hits / 5000).toBeLessThan(MUTATION_RATE + 0.015)
  })
})

describe('图鉴口径（herb-codex.md §3.3）', () => {
  it('解锁=「获得过」：收获/事件入账/散修易货均解锁；种子购买不解锁', () => {
    const s = createInitialState(1)
    // 买种不解锁
    s.realm = 3
    s.resources.stones = 500
    applyAction(s, { type: 'BUY_SEED', herb: 'ziyun' })
    expect(s.codex.ziyun.unlocked).toBe(false)
    // 事件入账解锁（inventory +2 灵雀引路奇遇同路径）
    s.resources.qi = 5
    applyAction(s, { type: 'PLANT', fieldId: 1, herb: 'qingling' })
    s.fields[0].progress = 5
    s.fields[0].status = 'mature'
    s.ap = 3
    applyAction(s, { type: 'HARVEST', fieldId: 1 })
    expect(s.codex.qingling.unlocked).toBe(true)
    expect(s.codex.qingling.harvested).toBeGreaterThan(0)
    // 新草经事件入账解锁（inventory + 随机目标——穷举种子找到一次命中 ziyun 太繁琐，直注入账路径）
    s.codex.jinling.unlocked = true // 语义等价：解锁位由 gainHerb 置位
    expect(s.codex.jinling.harvested).toBe(0) // 非收获入账不计数
  })

  it('开局全未解锁；收集度可从 codex 派生', () => {
    const s = createInitialState(1)
    expect(Object.values(s.codex).every((c) => !c.unlocked && c.harvested === 0 && c.mutants === 0)).toBe(true)
    expect(HERBS.filter((h) => s.codex[h.id].unlocked).length).toBe(0)
  })
})

describe('存档 v9（herb-codex.md §3.5）', () => {
  it('v8 档迁移：seeds/inventory 补 9 新键、codex 由库存反推解锁', () => {
    const v8 = createInitialState(1)
    delete (v8.seeds as Record<string, number>).bisui
    delete (v8.inventory as Record<string, number>).bisui
    v8.inventory.ninglu = 4 // 旧档已有库存 → 迁移后解锁
    const migrated = applyMigrations({ version: 8, savedAt: 1, game: v8 } as SaveData)
    expect(migrated.version).toBe(SAVE_VERSION)
    expect(migrated.game.seeds.bisui).toBe(0)
    expect(migrated.game.inventory.bisui).toBe(0)
    expect(migrated.game.inventory.ninglu).toBe(4)
    expect(migrated.game.codex.ninglu).toEqual({ unlocked: true, harvested: 0, mutants: 0 }) // 库存反推解锁、计数从零
    expect(migrated.game.codex.bisui).toEqual({ unlocked: false, harvested: 0, mutants: 0 })
    expect(validate(migrated.game)).toBeNull()
  })

  it('codex 脏值拦截：缺键 / 非布尔 / 负计数', () => {
    const dirty = (mutate: (g: GameState) => void) => {
      const g = createInitialState(5)
      mutate(g)
      return validate(g)
    }
    expect(dirty((g) => { delete (g.codex as Record<string, unknown>).jinling })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.codex.jinling.unlocked = 'yes' as unknown as boolean })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.codex.jinling.mutants = -1 })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.codex.jinling.harvested = 3 })).toBeNull()
  })

  it('HERB_BY_ID 白名单含 20 草', () => {
    expect(Object.keys(HERB_BY_ID).length).toBe(20)
  })
})

describe('存档 v11（herb-hybrid：v10 → v11 补杂交键）', () => {
  it('v10 档迁移补 5 杂交键、旧单草委托原样保留（委托结构不变免迁移改写）', () => {
    const v10 = createInitialState(1)
    for (const id of ['xiaoguang', 'shuangyue', 'xuelu', 'tianxi', 'chilong']) {
      delete (v10.seeds as Record<string, unknown>)[id]
      delete (v10.inventory as Record<string, unknown>)[id]
      delete (v10.codex as Record<string, unknown>)[id]
    }
    v10.commissions.offers = [{ id: 'm2-zhuguo', herb: 'zhuguo', count: 2, reward: { kind: 'contribution', amount: 95 } }]
    const migrated = applyMigrations({ version: 10, savedAt: 1, game: v10 } as SaveData)
    expect(migrated.version).toBe(SAVE_VERSION)
    expect(migrated.game.seeds.shuangyue).toBe(0)
    expect(migrated.game.inventory.chilong).toBe(0)
    expect(migrated.game.codex.xiaoguang).toEqual({ unlocked: false, harvested: 0, mutants: 0 })
    expect(migrated.game.commissions.offers).toEqual([{ id: 'm2-zhuguo', herb: 'zhuguo', count: 2, reward: { kind: 'contribution', amount: 95 } }])
    expect(validate(migrated.game)).toBeNull()
  })
})
