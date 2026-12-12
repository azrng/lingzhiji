import { describe, expect, it } from 'vitest'
import { createInitialState, dispatch } from '../engine'
import { HERBS, HYBRIDS } from '../constants'
import { journeyGuidance } from '../journey'
import { applyMigrations, SAVE_VERSION, exportCode, importCode, validate, type SaveData } from '../save'

describe('首轮修行与当前要事', () => {
  it('按真实状态引导，并只在成功收获后进入收成说明；刷新导码保留进度', () => {
    let game = createInitialState(1)
    game = dispatch(game, { type: 'TUTORIAL_DONE' }).state
    expect(game.resources.qi).toBe(1)
    expect(journeyGuidance(game).firstJourney?.step).toBe(1)
    expect(journeyGuidance(game).firstAction).toBe('field')
    game = dispatch(game, { type: 'PLANT', fieldId: 1, herb: 'qingling' }).state
    expect(journeyGuidance(game).firstJourney?.title).toBe('等待灵草成熟')
    expect(dispatch(game, { type: 'HARVEST', fieldId: 1 }).state.firstJourney.harvested).toBe(false)
    game.fields[0].status = 'mature'
    game = dispatch(game, { type: 'HARVEST', fieldId: 1 }).state
    expect(journeyGuidance(game).firstJourney?.title).toBe('为收成安排去处')
    const restored = importCode(exportCode(game))
    expect(restored.ok).toBe(true)
    expect(restored.state?.firstJourney.harvested).toBe(true)
    expect(dispatch(restored.state!, { type: 'JOURNEY_DISMISS' }).state.firstJourney.dismissed).toBe(true)
  })

  it('跳过说明永久关闭引导；当日奖励已领且无灵气时不提示重复领奖', () => {
    const fresh = createInitialState(1)
    const skipped = dispatch(fresh, { type: 'TUTORIAL_DONE', skipJourney: true }).state
    expect(journeyGuidance(skipped).firstJourney).toBeNull()
    const game = dispatch(fresh, { type: 'TUTORIAL_DONE' }).state
    game.resources.qi = 0
    expect(journeyGuidance(game).firstAction).toBe('quiz')
    game.quizDaily.done = true
    expect(journeyGuidance(game).firstAction).toBe('time')
    game.meditationDays = 2
    expect(journeyGuidance(game).firstJourney?.description).toContain('今日任务奖励已领，再累计加速 1 天')
    expect(journeyGuidance(game, game.realDay.today + 1).firstAction).toBe('quiz')
    expect(game.quizDaily.done).toBe(true)
  })

  it('单株先熟时引导等待，混合田况只推荐收取不破坏相融的田', () => {
    const g = createInitialState(13)
    g.tutorialDone = true
    Object.assign(g.fields[0], { herb: 'ninglu', status: 'mature' })
    Object.assign(g.fields[1], { herb: 'chisui', status: 'growing', progress: 7 })
    expect(journeyGuidance(g).firstAction).toBe('time')
    expect(journeyGuidance(g).tips[0].text).toContain('等')
    expect(journeyGuidance(g).tips[0].text).not.toContain('等待收获')
    Object.assign(g.fields[2], { herb: 'qingling', status: 'mature' })
    expect(journeyGuidance(g).tips[0].text).toContain('3 号田')
    expect(journeyGuidance(g).tips[0].text).not.toContain('2 块灵田已成熟')
    g.fields[1].status = 'mature'
    expect(journeyGuidance(g).tips[0].text).toContain('相融')
    expect(journeyGuidance(g).firstAction).toBe('field')
  })

  it('筑基后空闲时提示配方或未培育的种子，已有在田植株不重复推荐', () => {
    const g = createInitialState(1)
    g.realm = 9
    Object.assign(g.fields[0], { herb: 'ninglu', status: 'growing' })
    expect(journeyGuidance(g).tips[0].text).toContain('赤髓参与凝露花')
    expect(journeyGuidance(g).tips[0].text).not.toContain('血露花')
    g.codex.tianxi.unlocked = true
    g.seeds.tianxi = 2
    expect(journeyGuidance(g).tips[0].text).toContain('种下天息草')
    Object.assign(g.fields[1], { herb: 'tianxi', status: 'growing' })
    expect(journeyGuidance(g).tips[0].text).not.toContain('天息草')
    g.day = 29
    expect(journeyGuidance(g).tips.map(t => t.id)).toEqual(['quota'])
    g.day = 1
    for (const { id } of HYBRIDS) g.codex[id].harvested = 1
    g.codex.qingling.harvested = 28
    expect(journeyGuidance(g).tips[0].text).toContain('青灵草再收至多 2 株')
    for (const { id } of HERBS) g.codex[id].mutants = 1
    g.codex.chilong.mutants = 0
    expect(journeyGuidance(g).tips[0].text).toContain('龙血藤与朱果相融')
    g.codex.chilong.mutants = 1
    g.codex.ziyun.mutants = 0
    expect(journeyGuidance(g).tips[0]).toMatchObject({ id: 'market', action: '前往坊市' })
    g.codex.ziyun.mutants = 1
    expect(journeyGuidance(g).tips).toEqual([])
  })

  it('灵田被收回导致田号不相邻时先提示赎回，有杂交种可直接播种则不催赎', () => {
    let g = createInitialState(8)
    g.realm = 9
    g.fields[1].status = 'confiscated'
    g.resources.contribution = 76
    expect(journeyGuidance(g).tips[0].text).toContain('赎回 2 号田还差 24 贡献')
    g.seeds.tianxi = 1
    expect(journeyGuidance(g).tips[0].text).toContain('种下天息草')
    g.seeds.tianxi = 0
    for (const { id } of HERBS) Object.assign(g.codex[id], { unlocked: true, harvested: 5, mutants: 1 })
    g.codex.chilong.mutants = 0
    g.resources.contribution = 100
    expect(journeyGuidance(g).tips[0].text).toContain('花 100 贡献赎回 2 号田')
    g = dispatch(g, { type: 'RECLAIM', fieldId: 2 }).state
    expect(g.resources.contribution).toBe(0)
    expect(journeyGuidance(g).tips[0].text).toContain('龙血藤与朱果相融')
  })

  it('要事按机缘、成熟、定额、委托的优先级派生，并按库存计算缺口', () => {
    const game = createInitialState(1)
    game.day = 26
    game.inventory.qingling = 10
    game.fields[0].status = 'mature'
    game.encounter.pendingChoice = 'buriedCache'
    game.commissions.active = { id: 'x', herb: 'ninglu', count: 2, reward: { kind: 'stones', amount: 30 } }
    expect(journeyGuidance(game).tips.map((tip) => tip.id)).toEqual(['encounter', 'mature', 'quota'])
    expect(journeyGuidance(game).tips[2].text).toContain('还差 5')
    game.encounter.pendingChoice = null
    const tips = journeyGuidance(game).tips
    expect(tips[2].text).toContain('凝露花 2 株')
    game.inventory.ninglu = 2
    expect(journeyGuidance(game).tips.at(-1)?.text).toContain('材料已备齐')
  })

  it('杂交委托缺种可按配方补种，已有种子或田中预计足量时不再催配对', () => {
    const g = createInitialState(14)
    g.realm = 9
    g.codex.xuelu.unlocked = true
    g.commissions.active = { id: 'hybrid', herb: 'xuelu', count: 1, reward: { kind: 'stones', amount: 80 } }
    const tip = () => journeyGuidance(g).tips.find(t => t.id === 'commission')!.text
    expect(tip()).toContain('赤髓参与凝露花在相邻灵田相融取种')
    g.seeds.xuelu = 1
    expect(tip()).not.toContain('取种')
    g.seeds.xuelu = 0
    Object.assign(g.fields[0], { herb: 'xuelu', status: 'growing', curYield: 2 })
    expect(tip()).toContain('田中预计 2 株')
    expect(tip()).not.toContain('取种')
    g.fields[0].curYield = 0
    g.fields[1].status = 'confiscated'
    expect(tip()).toContain('赎回')
  })

  it('闲时只推有库存的委托，优先能留足定额的选项，接取后区分在田与入仓', () => {
    const g = createInitialState(1)
    g.day = 31
    g.inventory.qingling = 19
    g.commissions.offers = [
      { id: 'large', herb: 'qingling', count: 10, reward: { kind: 'stones', amount: 40 } },
      { id: 'small', herb: 'qingling', count: 4, reward: { kind: 'contribution', amount: 8 } },
    ]
    expect(journeyGuidance(g).tips[0].text).toContain('贡献 +8。交付后仍够缴定额')
    g.commissions.acceptedThisMonth = true
    expect(journeyGuidance(g).tips).toEqual([])
    g.commissions.active = g.commissions.offers[0]
    expect(journeyGuidance(g).tips[0].text).toContain('交付后定额还差 6 当量，可跨月交付')
    g.inventory.qingling = 7
    Object.assign(g.fields[0], { status: 'growing', herb: 'qingling', curYield: 6 })
    g.gongfa = 3
    expect(journeyGuidance(g).tips[0].text).toContain('青灵草 3 株（田中预计 7 株）')
    expect(dispatch(g, { type: 'COMMISSION_DELIVER' }).reason).toBe('NO_HERB')
  })

  it('旧档迁移保留数据但不强制引导，新版脏值拒绝', () => {
    const game = createInitialState(1)
    game.resources.stones = 123
    const legacy = { ...game } as Partial<typeof game>
    delete legacy.firstJourney
    const migrated = applyMigrations({ version: 12, savedAt: 1, game: legacy } as SaveData)
    expect(migrated.version).toBe(SAVE_VERSION)
    expect(migrated.game.resources.stones).toBe(123)
    expect(migrated.game.firstJourney).toEqual({ dismissed: true, harvested: false })
    expect(validate(migrated.game)).toBeNull()
    expect(validate({ ...game, firstJourney: { dismissed: 'yes', harvested: false } })).toBe('BAD_SHAPE')
  })

  it('筑基成绩单与月末结算重叠时仍可关闭，继续完成定额', () => {
    const game = createInitialState(1)
    game.phase = 'quota'
    const result = dispatch(game, { type: 'MILESTONE_SHOWN' })
    expect(result.ok).toBe(true)
    expect(result.state.milestoneShown).toBe(true)
    expect(result.state.phase).toBe('quota')
  })
})
