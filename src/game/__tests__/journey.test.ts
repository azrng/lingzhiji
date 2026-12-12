import { describe, expect, it } from 'vitest'
import { createInitialState, dispatch } from '../engine'
import { journeyGuidance } from '../journey'
import { applyMigrations, SAVE_VERSION, exportCode, importCode, validate, type SaveData } from '../save'

describe('首轮修行与当前要事', () => {
  it('按真实状态引导，并只在成功收获后进入收成说明；刷新导码保留进度', () => {
    let game = createInitialState(1)
    game = dispatch(game, { type: 'TUTORIAL_DONE' }).state
    expect(journeyGuidance(game).firstAction).toBe('quiz')
    game.resources.qi = 1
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
    game.quizDaily.done = true
    expect(journeyGuidance(game).firstAction).toBe('time')
    expect(journeyGuidance(game).firstJourney?.description).toContain('今日任务奖励已领')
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
