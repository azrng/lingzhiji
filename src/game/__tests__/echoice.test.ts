import { describe, expect, it } from 'vitest'
import { applyAction, createInitialState, runMeditationBatch } from '../engine'
import { applyMigrations, exportCode, importCode, SAVE_VERSION, validate, type SaveData } from '../save'
import { encounterOf, encounterOptions } from '../encounterOptions'
import { createRng } from '../rng'
import type { EncounterId, GameState } from '../types'

// 构造「明日入队特殊奇遇 + 入定」的场景：预掷入队后跑 1 天入定管线即触发挂起判定
function meditating(seed = 1, queued: EncounterId): GameState {
  const s = createInitialState(seed)
  s.encounter.queued = queued
  return s
}

describe('入定挂起：挂起判定（encounter-choices.md §3.2）', () => {
  it('入定中特殊档挂起：不结算不置冷却，pendingChoice 留档', () => {
    const s = meditating(1, 'hermitSeeds')
    const info = runMeditationBatch(s, createRng(s.rngState), 1)
    expect(info).not.toBeNull()
    expect(info!.pendingChoice).toBe('hermitSeeds')
    expect(s.encounter.pendingChoice).toBe('hermitSeeds')
    expect(s.encounter.queued).not.toBe('hermitSeeds') // 队列已清空（第 6 步预掷的明日奇遇可再入队，预告=必然）
    expect(s.encounter.cooldowns.hermitSeeds).toBeUndefined() // 冷却在选择时才置位
    // 折叠保留清单含机缘待决条目（队首是「入定 N 天」摘要）
    expect(s.log.some((l) => l.title === '机缘待决 · 神秘修士赠种')).toBe(true)
  })

  it('传说档同样挂起；选择前 seenOnce 不留痕（选择时留痕）', () => {
    const s = meditating(2, 'masterCave')
    runMeditationBatch(s, createRng(s.rngState), 1)
    expect(s.encounter.pendingChoice).toBe('masterCave')
    expect(s.encounter.seenOnce).toEqual([])
  })

  it('手动 END_DAY 不挂：特殊档照常自动结算并置冷却', () => {
    const s = meditating(3, 'hermitSeeds')
    const dayBefore = s.day
    applyAction(s, { type: 'END_DAY' })
    expect(s.encounter.pendingChoice).toBeNull()
    expect(s.encounter.cooldowns.hermitSeeds).toBe(dayBefore + 7) // 兑现时点置冷却（advanceDay 后 s.day 已 +1）
    // 自动结算走原日志（奇遇 · 而非 机缘待决 ·）
    expect(s.log.some((l) => l.title === '奇遇 · 神秘修士赠种')).toBe(true)
  })

  it('普通档入定不挂：照常自动结算（日常节奏不打断）', () => {
    const s = meditating(4, 'sparrowGuide')
    runMeditationBatch(s, createRng(s.rngState), 1)
    expect(s.encounter.pendingChoice).toBeNull()
    expect(s.encounter.cooldowns.sparrowGuide).toBeUndefined() // 普通档无冷却
  })

  it('挂起上限 1：已占位时第二个特殊档照常自动结算', () => {
    const s = meditating(5, 'buriedCache')
    runMeditationBatch(s, createRng(s.rngState), 1)
    expect(s.encounter.pendingChoice).toBe('buriedCache')
    // 再入队一个特殊档并推进一天：占位中 → 自动结算
    s.encounter.queued = 'youngBeast'
    runMeditationBatch(s, createRng(s.rngState), 1)
    expect(s.encounter.pendingChoice).toBe('buriedCache') // 原挂起保持
    expect(s.encounter.cooldowns.youngBeast).toBeDefined() // 第二个被自动结算
  })

  it('入定摘要与折叠：机缘待决进摘要行与保留清单', () => {
    const s = meditating(6, 'hermitSeeds')
    runMeditationBatch(s, createRng(s.rngState), 2)
    const summary = s.log.find((l) => l.title.startsWith('入定'))
    expect(summary?.text).toContain('机缘待决')
    expect(s.log.some((l) => l.title === '机缘待决 · 神秘修士赠种')).toBe(true)
  })
})

describe('抉择结算：ENCOUNTER_CHOOSE（encounter-choices.md §3.2/§3.3）', () => {
  it('选项 A 结算生效：buriedCache 独占遗藏 灵石 +30，挂起清空并置冷却', () => {
    const s = meditating(7, 'buriedCache')
    runMeditationBatch(s, createRng(s.rngState), 1)
    const before = s.resources.stones
    const r = applyAction(s, { type: 'ENCOUNTER_CHOOSE', option: 0 })
    expect(r.ok).toBe(true)
    expect(s.resources.stones).toBe(before + 30)
    expect(s.encounter.pendingChoice).toBeNull()
    expect(s.encounter.cooldowns.buriedCache).toBe(s.day + 7)
    expect(s.log[0].title).toBe('机缘了结 · 独占遗藏')
  })

  it('选项 B 结算生效：hermitSeeds 改要盘缠 灵石 +25，冷却照置', () => {
    const s = meditating(8, 'hermitSeeds')
    runMeditationBatch(s, createRng(s.rngState), 1)
    const before = s.resources.stones
    expect(applyAction(s, { type: 'ENCOUNTER_CHOOSE', option: 1 }).ok).toBe(true)
    expect(s.resources.stones).toBe(before + 25)
    expect(s.seeds.qingling).toBe(3) // 未收赠种：种子不变
    expect(s.encounter.cooldowns.hermitSeeds).toBe(s.day + 7)
  })

  it('传说档选择时留痕：masterCave 择 B 后 seenOnce 记录（全存档限一次生效）', () => {
    const s = meditating(9, 'masterCave')
    runMeditationBatch(s, createRng(s.rngState), 1)
    expect(applyAction(s, { type: 'ENCOUNTER_CHOOSE', option: 1 }).ok).toBe(true)
    expect(s.encounter.seenOnce).toEqual(['masterCave'])
    expect(s.resources.insight).toBe(22)
    expect(s.resources.stones).toBe(50 + 15)
  })

  it.each(['fieldMutation', 'ancientSpring'] as const)('%s 空田有种可取，收益与预览一致且只结算一次', (id) => {
    const s = meditating(10, id)
    runMeditationBatch(s, createRng(s.rngState), 1)
    const before = s.seeds.ninglu
    expect(encounterOptions(s, id)?.[0].text).toBe('凝露花种子 ×1')
    expect(applyAction(s, { type: 'ENCOUNTER_CHOOSE', option: 0 }).ok).toBe(true)
    expect(s.encounter.pendingChoice).toBeNull()
    expect(applyAction(s, { type: 'ENCOUNTER_CHOOSE', option: 0 }).ok).toBe(false)
    expect(s.seeds.ninglu).toBe(before + 1)
  })

  it.each([0, 1] as const)('加速结束时唯一一块田刚成熟仍可兑现选项 %i', option => {
    const s = meditating(10, 'fieldMutation')
    Object.assign(s.fields[0], { status: 'growing', herb: 'qingling', curYield: 5, progress: 4, dry: 0 })
    runMeditationBatch(s, createRng(s.rngState), 1)
    expect(s.fields[0].status).toBe('mature')
    const before = s.fields[0].curYield!
    const preview = encounterOptions(s, 'fieldMutation')![option].text
    expect(preview).toContain('1 号田 · 青灵草')
    expect(applyAction(s, { type: 'ENCOUNTER_CHOOSE', option }).ok).toBe(true)
    expect(s.log[0].text).toBe(preview)
    expect(s.fields[0].curYield).toBe(before + option * 2)
    expect(!!s.fields[0].mutationGuaranteed).toBe(option === 0)
  })

  it('优先补齐杂交异株，已有保底不重复指定，筑基后只补已知配方的父本', () => {
    const s = createInitialState(1)
    s.realm = 9
    Object.assign(s.fields[0], { status: 'growing', herb: 'qingling', curYield: 5 })
    Object.assign(s.fields[1], { status: 'mature', herb: 'chilong', curYield: 2 })
    const first = () => encounterOptions(s, 'fieldMutation')![0].text
    expect(first()).toContain('2 号田')
    s.fields[1].mutationGuaranteed = true
    expect(first()).toContain('1 号田')
    s.codex.qingling.harvested = 29
    expect(first()).not.toContain('天息草')
    s.codex.tianxi.unlocked = true
    s.codex.tianxi.harvested = 5
    expect(first()).toBe('天心莲种子 ×1，可用于培育天息草')
    s.encounter.pendingChoice = 'youngBeast'
    applyAction(s, { type: 'ENCOUNTER_CHOOSE', option: 0 })
    expect(s.seeds.tianxi).toBe(0)
    expect(s.seeds.tianxin).toBe(1)
    expect(first()).not.toContain('天息草')
  })

  it('无挂起时选择拒绝（INVALID_TARGET）；月末定额相被全局门控拒绝', () => {
    const s = createInitialState(11)
    expect(applyAction(s, { type: 'ENCOUNTER_CHOOSE', option: 0 }).reason).toBe('INVALID_TARGET')
    s.encounter.pendingChoice = 'buriedCache'
    s.phase = 'quota'
    expect(applyAction(s, { type: 'ENCOUNTER_CHOOSE', option: 0 }).reason).toBe('INVALID_TARGET')
  })

  it('growth 类选项作用于全田：ancientSpring 引泉入田 生长 +3', () => {
    const s = meditating(12, 'ancientSpring')
    s.fields[0] = { id: 1, status: 'growing', herb: 'qingling', progress: 0, curYield: 5, dry: 0, halved: false, fertility: 1 }
    runMeditationBatch(s, createRng(s.rngState), 1)
    const progressBefore = s.fields[0].progress!
    expect(applyAction(s, { type: 'ENCOUNTER_CHOOSE', option: 0 }).ok).toBe(true)
    expect(s.fields[0].progress).toBe(progressBefore + 3)
  })
})

describe('幼兽重逢', () => {
  it.each([
    { first: 0, memory: '青布', road: 1, path: 'brook', farewell: '溪畔送别' },
    { first: 1, memory: '灵石', road: 0, path: 'bamboo', farewell: '竹林送别' },
  ] as const)('选择与重载保留上次的$memory，通往$farewell', ({ first, memory, road, path, farewell }) => {
    let s = meditating(14, 'youngBeast')
    runMeditationBatch(s, createRng(s.rngState), 1)
    const choose = (option: 0 | 1) => applyAction(s, { type: 'ENCOUNTER_CHOOSE', option })
    expect(s.encounter.beastPath).toBe('unmet')
    expect(choose(first).ok).toBe(true)
    expect(choose(first).ok).toBe(false)
    s.day += 7
    s.encounter.pendingChoice = 'youngBeast'
    s = importCode(exportCode(s)).state!
    expect(encounterOf(s, 'youngBeast').hint).toContain(memory)
    expect(choose(road).ok).toBe(true)
    s.day += 7
    s.encounter.pendingChoice = 'youngBeast'
    s = importCode(exportCode(s)).state!
    expect(s.encounter.beastPath).toBe(path)
    expect(encounterOf(s, 'youngBeast').name).toBe(farewell)
    expect(encounterOptions(s, 'youngBeast')![0].effect.kind).toBe('seed')
    Object.assign(s.fields[0], { status: 'growing', herb: 'qingling', progress: 0, dry: 0, curYield: 5, halved: false })
    const preview = encounterOptions(s, 'youngBeast')![0]
    expect(preview.effect.kind).toBe(path === 'bamboo' ? 'mutation' : 'growth')
    expect(choose(0).ok).toBe(true)
    expect(s.log[0].text).toContain(farewell)
    expect(s.log[0].text).toContain(preview.text)
    expect(!!s.fields[0].mutationGuaranteed).toBe(path === 'bamboo')
    expect(s.fields[0].progress).toBe(path === 'brook' ? 3 : 0)
    expect(s.encounter.beastPath).toBe('home')
    expect(encounterOf(s, 'youngBeast').name).toBe('白鹿归来')
    expect(encounterOptions(s, 'youngBeast')![0].effect.kind).toBe('seed')
  })

  it('手动过日按第一项推进，归来后不再反复送别', () => {
    const s = createInitialState(15)
    const titles = ['救助幼兽', '铜铃引路', '竹林送别', '白鹿归来', '白鹿归来']
    for (const [i, title] of titles.entries()) {
      s.day = 1 + i * 7
      s.encounter.queued = 'youngBeast'
      const option = encounterOptions(s, 'youngBeast')![0]
      expect(applyAction(s, { type: 'END_DAY' }).ok).toBe(true)
      expect(s.encounter.cooldowns.youngBeast).toBe(8 + i * 7)
      expect(s.log.find(l => l.title.startsWith('奇遇 · '))).toMatchObject({
        title: '奇遇 · ' + title,
        text: expect.stringContaining(option.label),
      })
    }
  })

  describe('筑基后白鹿按季节重逢', () => {
    function visit(day: number) {
      const g = createInitialState(156)
      Object.assign(g, { day, realm: 9, cultivation: 1500 })
      g.tribulation.status = 'done'
      g.encounter.beastPath = 'home'
      g.encounter.pendingChoice = 'youngBeast'
      return g
    }
    const choose = (g: GameState, option: 0 | 1) => applyAction(g, { type: 'ENCOUNTER_CHOOSE', option })

    it('生发季只养最贫瘠的空田，重开按当前田况选田，无法养地时有替代', () => {
      const g = visit(60)
      g.fields[1].fertility = 0
      g.fields[2].fertility = 0
      const snapshot = structuredClone(g)
      expect(encounterOptions(g, 'youngBeast')![1].effect).toEqual({ kind: 'fertility', fieldId: 2 })
      expect(g).toEqual(snapshot)
      Object.assign(g.fields[1], { status: 'growing', herb: 'ninglu', progress: 1, dry: 0, curYield: 2, halved: false })
      const loaded = importCode(exportCode(g)).state!
      expect(encounterOptions(loaded, 'youngBeast')![1].text).toContain('3 号空田')
      expect(choose(loaded, 1).ok).toBe(true)
      expect(choose(loaded, 1).ok).toBe(false)
      expect(loaded.fields.map(f => f.fertility)).toEqual([1, 0, 1])
      expect(loaded.encounter.cooldowns.youngBeast).toBe(67)
      expect(loaded.encounter.beastPath).toBe('home')
      for (const f of g.fields) if (f.status === 'empty') f.fertility = 2
      expect(encounterOptions(g, 'youngBeast')![1].effect).toEqual({ kind: 'resource', resource: 'stones', amount: 18 })
    })

    it('长养季催熟不越界，临溪吐纳只给可容纳的灵气，满时改给贡献', () => {
      const g = visit(61)
      expect(encounterOf(g, 'youngBeast').name).toBe('白鹿踏溪')
      expect(encounterOptions(g, 'youngBeast')![0].effect.kind).toBe('seed')
      g.resources.qi = 8
      expect(encounterOptions(g, 'youngBeast')![1].text).toBe('灵气 +1')
      expect(choose(g, 1).ok).toBe(true)
      expect(g.resources.qi).toBe(9)
      g.day = 120
      expect(encounterOptions(g, 'youngBeast')![1].text).toBe('贡献 +9')
      Object.assign(g.fields[0], { status: 'growing', herb: 'qingling', progress: 4, dry: 0, curYield: 5, halved: false })
      g.encounter.queued = 'youngBeast'
      const option = encounterOptions(g, 'youngBeast')![0]
      expect(applyAction(g, { type: 'END_DAY' }).ok).toBe(true)
      expect(g.fields[0]).toMatchObject({ status: 'mature', progress: 5 })
      expect(g.log.find(l => l.title === '奇遇 · 白鹿踏溪')!.text).toContain(option.label)
    })

    it('收藏季避开已保底的田，修为可跨阶段，圆满后改为贡献，下一轮生发季恢复取种', () => {
      const g = visit(121)
      expect(encounterOf(g, 'youngBeast').name).toBe('白鹿衔穗')
      expect(encounterOptions(g, 'youngBeast')![0].effect.kind).toBe('seed')
      for (const field of g.fields.slice(0, 2)) Object.assign(field, { status: 'mature', herb: 'qingling', curYield: 5 })
      g.fields[0].mutationGuaranteed = true
      expect(encounterOptions(g, 'youngBeast')![0].effect).toEqual({ kind: 'mutation', fieldId: 2 })
      g.cultivation = 3195
      expect(choose(g, 1).ok).toBe(true)
      expect(g.cultivation).toBe(3213)
      expect(g.log.some(l => l.title === '突破筑基圆满')).toBe(true)
      expect(encounterOptions(g, 'youngBeast')![1].text).toBe('贡献 +12')
      g.day = 181
      expect(encounterOf(g, 'youngBeast').name).toBe('白鹿归来')
    })
  })

  it('v17 原有的待决、预告和冷却保持，v18 非法分支拒绝读取', () => {
    const game = JSON.parse(JSON.stringify(createInitialState(16)))
    delete game.encounter.beastPath
    game.encounter.pendingChoice = 'youngBeast'
    game.encounter.queued = 'sparrowGuide'
    game.encounter.cooldowns.buriedCache = 5
    const migrated = applyMigrations({ version: 17, savedAt: 1, game })
    expect(migrated.game.encounter).toEqual({ ...game.encounter, beastPath: 'unmet' })
    expect(validate(migrated.game)).toBeNull()
    expect(validate(game)).toBe('BAD_SHAPE')
    game.encounter.beastPath = 'unknown'
    expect(validate(game)).toBe('BAD_SHAPE')
  })
})

describe('存档 v10 共享窗口：pendingChoice 校验与迁移（encounter-choices.md §3.5）', () => {
  it('pendingChoice 白名单校验：选项表外的 id 拒绝', () => {
    const dirty = (mutate: (g: GameState) => void) => {
      const g = createInitialState(5)
      mutate(g)
      return validate(g)
    }
    expect(dirty((g) => { g.encounter.pendingChoice = 'sparrowGuide' as EncounterId })).toBe('BAD_SHAPE') // 普通档不在选项表
    expect(dirty((g) => { g.encounter.pendingChoice = 'buriedCache' })).toBeNull()
    expect(dirty((g) => { g.encounter.pendingChoice = 'ghost' as EncounterId })).toBe('BAD_SHAPE')
  })

  it('v9 档迁移补 pendingChoice: null 且校验通过；挂起随档走', () => {
    const v9 = { version: 9, savedAt: 1, game: createInitialState(1) } as SaveData
    const migrated = applyMigrations(v9)
    expect(migrated.version).toBe(SAVE_VERSION)
    expect(migrated.game.encounter.pendingChoice).toBeNull()
    expect(validate(migrated.game)).toBeNull()
    // 挂起态存档合法（跨现实日持久）
    migrated.game.encounter.pendingChoice = 'ancientSpring'
    expect(validate(migrated.game)).toBeNull()
  })
})
