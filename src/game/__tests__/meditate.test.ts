// 入定 UI 助手单测（time-decouple.md §3，T54 修订口径）：快照派生、确定性预演（成熟/闭关纳灵）、
// 结果轨迹与真实 dispatch 同源（同 rngState 确定性一致）；
// 引擎侧口径：入定闭关灵泉阵护田不缺水（applyDrought dryExempt）+ 每满 3 天聚 1 灵气（上限截断）
import { describe, expect, it } from 'vitest'
import { createInitialState, dispatch } from '../engine'
import { MEDITATE_QI_EVERY } from '../constants'
import { accelerationBlock, accelerationPlan, meditatePreview, meditateRunInfo, meditateSnapshot } from '../meditate'
import { exportCode, importCode, applyMigrations, validate, type SaveData } from '../save'
import type { GameState } from '../types'

// 两块田固定开局：1 号青灵草近熟（3/5，已缺水 1 天）、2 号按用例选青灵草或喜湿的凝露花
function planted(seed = 42, second: 'qingling' | 'ninglu' = 'qingling'): GameState {
  let s = createInitialState(seed)
  s.resources.qi = 5
  s.seeds.ninglu = 1
  s = dispatch(s, { type: 'PLANT', fieldId: 1, herb: 'qingling' }).state
  s = dispatch(s, { type: 'PLANT', fieldId: 2, herb: second }).state
  s.fields[0].progress = 3 // 3/5：入定第 2 天成熟
  s.fields[0].dry = 1 // 已缺水 1 天
  return s
}

describe('meditateSnapshot：从 GameState 派生', () => {
  it('生长中/成熟田块进入快照，空田不进；月末（第 30 日）置 quotaPending', () => {
    const s = planted(42, 'ninglu')
    const snap = meditateSnapshot(s)
    expect(snap.monthDay).toBe(1)
    expect(snap.quotaPending).toBe(false)
    expect(snap.fields.map((f) => f.field)).toEqual([1, 2])
    expect(snap.fields[0]).toMatchObject({ herbName: '青灵草', status: 'growing', progress: 3, days: 5, dryStreak: 1 })
    expect(snap.fields[1]).toMatchObject({ herbName: '凝露花', wet: true }) // 喜湿特质透出
    s.day = 30
    expect(meditateSnapshot(s).quotaPending).toBe(true)
  })
})

describe('meditatePreview：确定性预演（纯数学，不含事件催熟）', () => {
  it('成熟田按剩余天数判定；闭关纳灵按满 3 天计 1 点', () => {
    const s = planted()
    s.resources.qi = 0
    const p = meditatePreview(s, 2)!
    expect(p.newMonthDay).toBe(3)
    expect(p.stoppedAtMonthEnd).toBe(false)
    // 1 号田剩 2 天 ≤ 2 → 预演成熟；2 天 < 3 → 无聚灵
    expect(p.matured).toEqual([{ field: 1, herbName: '青灵草' }])
    expect(p.qiGain).toBe(0)
  })

  it('聚灵随跨度增长且受灵气上限截断', () => {
    const s = planted(42, 'ninglu')
    s.resources.qi = 0
    expect(meditatePreview(s, 3)!.qiGain).toBe(1) // 3/3 = 1
    expect(meditatePreview(s, 7)!.qiGain).toBe(2) // 7/3 = 2
    // 练气一层上限 5：qi 4 时最多再入 1（27 天应得 9，截断为 1）
    s.resources.qi = 4
    expect(meditatePreview(s, 27)!.qiGain).toBe(1)
    // 灵气已满：不再聚灵
    s.resources.qi = 5
    expect(meditatePreview(s, 7)!.qiGain).toBe(0)
  })

  it('月末（quotaPending）与非法跨度返回 null', () => {
    const s = planted()
    s.day = 30
    expect(meditatePreview(s, 1)).toBeNull()
    s.day = 29
    expect(meditatePreview(s, 2)).toBeNull() // 29 + 2 > 30
    expect(meditatePreview(s, 1.5)).toBeNull()
    expect(meditatePreview(s, 0)).toBeNull()
  })
})

describe('入定引擎口径（T54）：灵泉阵护田 + 闭关纳灵', () => {
  it('入定 4 天不累计缺水、不减产（换旧口径下第 3 天必减半的场景）', () => {
    const s = planted() // 2 号田青灵草 0/5：4 天无浇灌，旧口径第 3 天即减半
    s.resources.qi = 0
    const r = dispatch(s, { type: 'MEDITATE', days: 4 })
    expect(r.ok).toBe(true)
    const f2 = r.state!.fields[1]
    expect(f2.status).toBe('growing') // 4/5 仍在长
    expect(f2.dry).toBe(0) // 入定前 0，4 天无浇灌也不累计
    expect(f2.halved).toBe(false)
    expect(f2.curYield).toBeGreaterThanOrEqual(4) // 当令 6；虫害 −1 也 ≥5，减半则 ≤3
    expect(r.state!.log.some((l) => l.title === '缺水减产')).toBe(false)
    expect(r.state!.log.some((l) => l.title === '今日未浇灌')).toBe(false)
  })

  it('带着缺水 2 天入定不恶化：出关后 dry 保持 2（随后手动日再累计）', () => {
    const s = planted(7) // 2 号田青灵草（非喜湿，缺水口径真实生效）
    s.fields[1].dry = 2
    const r = dispatch(s, { type: 'MEDITATE', days: 3 })
    expect(r.ok).toBe(true)
    expect(r.state!.fields[1].dry).toBe(2)
    expect(r.state!.fields[1].halved).toBe(false)
  })

  it('闭关纳灵：每满 3 天 +1（floor），走 gainQi 上限截断', () => {
    const s = planted(9)
    s.resources.qi = 1
    const r = dispatch(s, { type: 'MEDITATE', days: 7 })
    expect(r.ok).toBe(true)
    expect(Math.floor(7 / MEDITATE_QI_EVERY)).toBe(2)
    expect(r.state!.resources.qi).toBe(3) // 1 + 2
    // 摘要日志带聚灵
    expect(r.state!.log.some((l) => l.title.startsWith('入定 7 天') && l.text.includes('聚灵 +2'))).toBe(true)
    // 灵气近满时截断
    const s2 = planted(11)
    s2.resources.qi = 4
    const r2 = dispatch(s2, { type: 'MEDITATE', days: 7 })
    expect(r2.state!.resources.qi).toBe(5) // 4 + 2 截断到上限 5
  })
})

describe('meditateRunInfo：与 dispatch MEDITATE 同源一致', () => {
  it('机缘与丹成按发生日停下，月末准备日不再推进', () => {
    const g = createInitialState(9)
    g.encounter.queued = 'buriedCache'
    g.meditationDays = 1
    expect(accelerationPlan(g)).toMatchObject({ days: 1, reason: '出现待决机缘', qiGain: 0, remaining: 1 })
    const next = dispatch(g, { type: 'MEDITATE', days: 1 }).state
    expect(next.encounter.pendingChoice).toBe('buriedCache')
    expect(accelerationPlan(next)).toBeNull()
    g.encounter.queued = null
    g.alchemy.brewing = { recipe: 'juqi', doneDay: g.day + 1 }
    expect(accelerationPlan(g)).toMatchObject({ days: 1, reason: '丹成可领' })
    g.day = 28
    expect(accelerationPlan(g)).toMatchObject({ days: 1, reason: '接近月末' })
    g.day = 29
    expect(accelerationPlan(g)).toBeNull()
  })

  it('加速提前停在成熟日，按实走天数计算下次聚灵，不改原状态', () => {
    const game = planted(9)
    game.fields[0].progress = 4
    const before = structuredClone(game)
    expect(accelerationPlan(game)).toMatchObject({ days: 1, remaining: 2, qiGain: 0, reason: '灵草成熟' })
    expect(game).toEqual(before)
    game.meditationDays = 2
    game.resources.qi = 5
    expect(accelerationPlan(game)).toMatchObject({ days: 1, remaining: 3, qiGain: 0, capped: true })
    game.resources.qi = 3
    expect(accelerationPlan(game)).toMatchObject({ days: 1, remaining: 3, qiGain: 1, capped: false })
    const next = dispatch(game, { type: 'MEDITATE', days: 1 }).state
    expect(next.resources.qi).toBe(4)
    expect(accelerationBlock(next)).toMatch(/收获/)
    expect(accelerationPlan(next)).toBeNull()
  })

  it('分段加速跨存档累计，普通日不计入，预演和实际发放一致', () => {
    const game = createInitialState(7919)
    const two = dispatch(game, { type: 'MEDITATE', days: 2 }).state
    expect(two.meditationDays).toBe(2)
    const restored = importCode(exportCode(two)).state!
    const next = dispatch(restored, { type: 'END_DAY' }).state
    expect(meditatePreview(next, 1)?.qiGain).toBe(1)
    expect(meditateRunInfo(next, 1)?.qiGain).toBe(1)
    expect(next.meditationDays).toBe(2)
    const result = dispatch(next, { type: 'MEDITATE', days: 1 }).state
    expect(result.meditationDays).toBe(0)
    expect(result.resources.qi).toBe(dispatch(game, { type: 'MEDITATE', days: 3 }).state.resources.qi)
    next.resources.qi = 5
    expect(meditateRunInfo(next, 1)?.qiGain).toBe(0)
    expect(dispatch(next, { type: 'MEDITATE', days: 1 }).state.meditationDays).toBe(0)
  })

  it('等待收成略过单独成熟的父本，保留分段推进的结果、聚灵与事件', () => {
    const game = createInitialState(1)
    game.day = 31
    game.realm = 9
    game.cultivation = 1240
    game.tribulation.status = 'done'
    game.resources.qi = 3
    game.inventory.qingling = 20
    Object.assign(game.fields[0], { status: 'growing', herb: 'ninglu', progress: 4, curYield: 5, halved: false, dry: 0 })
    Object.assign(game.fields[1], { status: 'growing', herb: 'chisui', progress: 1, curYield: 3, halved: false, dry: 0 })
    const before = structuredClone(game)
    expect(accelerationPlan(game)!.days).toBeLessThanOrEqual(3)
    const plan = accelerationPlan(game, 'harvest')!
    expect(plan).toMatchObject({ days: 11, monthDay: 12, reason: '灵草成熟', paired: [1, 2], qiGain: 3, remaining: 1 })
    expect(game).toEqual(before)
    const after = dispatch(game, { type: 'MEDITATE', days: plan.days }).state
    expect(after.log[0].text).toContain('灵石 +30')
    expect(after.log.filter(l => l.title === '明日预告')).toHaveLength(1)
    expect(after.log.filter(l => l.title === '事件 · 虫害')).toHaveLength(2)
    expect(after.log.find(l => l.title === '事件 · 虫害')!.text).toMatch(/号田.*产量/)
    let partial = game
    for (const days of [3, 3, 3, 2]) partial = dispatch(partial, { type: 'MEDITATE', days }).state
    expect({ ...after, log: [] }).toEqual({ ...partial, log: [] })
    expect(validate(after)).toBeNull()
  })

  it('两侧父本未熟时提示先熟的邻株，预计天数从停止当天算起', () => {
    const game = createInitialState(1)
    const growing = { status: 'growing', curYield: 4, dry: 0, halved: false }
    Object.assign(game.fields[0], growing, { herb: 'chisui', progress: 1 })
    Object.assign(game.fields[1], growing, { herb: 'ninglu', progress: 6 })
    Object.assign(game.fields[2], growing, { herb: 'chisui', progress: 9 })
    const plan = accelerationPlan(game)!
    expect(plan).toMatchObject({
      days: 1, collect: [], waiting: [2], waitHints: ['2 号田先熟，再等约 2 天，3 号田成熟后可相融'],
    })
    const next = dispatch(game, { type: 'MEDITATE', days: plan.days }).state
    expect(accelerationPlan(next, 'harvest')).toMatchObject({ days: 2, paired: [2, 3], waitHints: [] })
  })

  it('等候时不会错过购买的聚灵符、丹成、奇遇和定额准备日', () => {
    const g = planted(1)
    g.fields[0].progress = 0
    g.resources.stones = 150
    const bought = dispatch(g, { type: 'BUY_CHARM', kind: 'infusion' }).state
    for (const mode of ['short', 'harvest'] as const) {
      const plan = accelerationPlan(bought, mode)!
      expect(plan).toMatchObject({ days: 1, reason: '灌注翻倍' })
      expect(dispatch(bought, { type: 'MEDITATE', days: plan.days }).state.pendingTomorrow.infusionDouble).toBe(true)
    }
    g.alchemy.brewing = { recipe: 'juqi', doneDay: 2 }
    g.encounter.queued = 'youngBeast'
    expect(accelerationPlan(g, 'harvest')).toMatchObject({ days: 1, reason: '出现待决机缘、丹成可领' })
    g.encounter.queued = null
    g.day = 20
    expect(accelerationPlan(g, 'harvest')).toMatchObject({ days: 1, reason: '月末将近，定额未足' })
    g.day = 28
    expect(accelerationPlan(g, 'harvest')).toMatchObject({ days: 1, monthDay: 29, reason: '接近月末' })
    expect(accelerationPlan(createInitialState(1), 'harvest')!.days).toBeLessThanOrEqual(3)
  })

  it('长加速零灵石失窃不抵扣次日收入，聚灵部分溢出且记录保留', () => {
    const g = createInitialState(108)
    g.realm = 9
    g.cultivation = 520
    g.tribulation.status = 'done'
    g.resources.stones = 0
    Object.assign(g.fields[0], { status: 'growing', herb: 'chilong', progress: 0, curYield: 3, dry: 0, halved: false })
    const plan = accelerationPlan(g, 'harvest')!
    expect(plan).toMatchObject({ days: 21, reason: '灌注翻倍', qiGain: 6, overflow: 1 })
    const next = dispatch(g, { type: 'MEDITATE', days: plan.days }).state
    expect(next.resources.stones).toBe(8)
    expect(next.resources.qi).toBe(9)
    expect(next.log[0].text).toContain('灵石 +8')
    expect(next.pendingTomorrow.infusionDouble).toBe(true)
    expect(next.log.find(l => l.title === '事件 · 灵石失窃')!.text).toContain('未受损失')
  })

  it('旧档不补发开局灵气，新档拒绝异常聚灵进度', () => {
    const game = createInitialState(1)
    game.resources.qi = 0
    const legacy: Partial<GameState> = { ...game }
    delete legacy.meditationDays
    const migrated = applyMigrations({ version: 16, savedAt: 1, game: legacy } as SaveData)
    expect(migrated.game).toEqual({ ...game, meditationDays: 0 })
    expect(validate(migrated.game)).toBeNull()
    for (const bad of [undefined, -1, 1.5, 3]) {
      expect(validate({ ...game, meditationDays: bad })).toBe('BAD_SHAPE')
    }
  })

  it('同一状态下副本轨迹与真实落盘的推进/月末/聚灵/预告一致', () => {
    const s = planted(9)
    s.resources.qi = 0
    s.day = 26
    const info = meditateRunInfo(s, 4)! // 26 + 4 = 30：月末出关
    const r = dispatch(s, { type: 'MEDITATE', days: 4 })
    expect(r.ok).toBe(true)
    expect(info.advancedDays).toBe(4)
    expect(info.stoppedAtMonthEnd).toBe(true)
    expect(info.qiGain).toBe(1) // floor(4/3)
    expect(r.state!.resources.qi).toBe(1)
    expect(r.state!.day).toBe(30)
    expect(r.state!.phase).toBe('quota')
    // 月末出关不出预告（定额结算接管过渡）
    expect(info.tomorrowHint).toBe('')
  })
})
