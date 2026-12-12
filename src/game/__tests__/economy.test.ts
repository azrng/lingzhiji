// 经济单测：折算取整方向、欠缴与收田、应急领种谓词（PRD §9/§10/§16.6）
import { describe, expect, it } from 'vitest'
import { autofillQuotaPlan, availableStock, commissionUse, convertRate, quotaAfterUse, quotaAtRisk, quotaPenalty, quotaPrefills, quotaReserve, quotaStock, saleSurplus, seedPrice } from '../economy'
import { letterFunding, letterOffer, spendingPreview } from '../storyLetters'
import { applyAction, dispatch, createInitialState } from '../engine'

describe('坊市筹款与交付预算', () => {
  it('交付与开炉共用定额边界，次月起跌破目标或最后十天继续动用不足的储备才提醒', () => {
    expect(quotaAtRisk(30, 15, 14)).toBe(false)
    expect(quotaAtRisk(31, 15, 14)).toBe(true)
    expect(quotaAtRisk(50, 14, 13)).toBe(false)
    expect(quotaAtRisk(51, 14, 13)).toBe(true)
    expect(quotaAtRisk(60, 20, 15)).toBe(false)
  })

  function waitingLetter() {
    const g = createInitialState(1)
    g.day = 31
    g.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
    g.commissions.active = letterOffer(g)
    Object.assign(g.inventory, { qingling: 18, xiaoguang: 1, xuanshen: 1 })
    return g
  }

  it('补卷缺口与送信费用分开，心得够了立即撤下补卷建议', () => {
    const g = waitingLetter()
    g.resources.stones = 319
    const before = structuredClone(g)
    expect(letterFunding(g)).toMatchObject({
      feeGap: 0, insightGap: 8, scrollGap: 1, goal: '补卷筹款', sale: { id: 'qingling', count: 1, value: 4 },
    })
    expect(spendingPreview(g, 120)).toMatchObject({ feeRisk: true, stones: 199, feeGap: 1 })
    expect(g).toEqual(before)
    g.resources.insight = 8
    expect(letterFunding(g)).toMatchObject({ feeGap: 0, insightGap: 0, scrollGap: 0, sale: null })
    g.resources.stones = 320
    expect(spendingPreview(g, 120)).toMatchObject({ feeRisk: false, stones: 200, feeGap: 0 })
  })

  it('先筹送信费，跨月行情变化后重算数量，不出售预留材料或最后 15 当量', () => {
    const g = waitingLetter()
    g.resources.stones = 191
    expect(letterFunding(g)).toMatchObject({ feeGap: 9, goal: '送信筹款', sale: { id: 'qingling', count: 3 } })
    g.day = 61
    g.market.current = 'sectPurchase'
    const sale = letterFunding(g)!.sale!
    expect(sale).toMatchObject({ id: 'qingling', count: 2, value: 12 })
    expect(applyAction(g, { type: 'SELL_HERB', herb: sale.id, count: sale.count }).ok).toBe(true)
    expect(letterFunding(g)).toMatchObject({ feeGap: 0, goal: '补卷筹款', sale: { id: 'qingling', count: 1 } })
    g.inventory.qingling--
    expect(letterFunding(g)?.sale).toBeNull()
    expect(g.inventory).toMatchObject({ xiaoguang: 1, xuanshen: 1 })
  })

  it('购种用折后实价。费用原本不足时只展示新差额，普通委托不扣留灵石', () => {
    const g = waitingLetter()
    g.realm = 5
    g.resources.stones = 211
    const price = seedPrice(g, 'ninglu')
    expect(spendingPreview(g, price)).toMatchObject({ feeGap: 0, feeRisk: false, stones: 200 })
    g.resources.stones = 210
    expect(spendingPreview(g, price)).toMatchObject({ feeGap: 1, feeRisk: true, stones: 199 })
    g.resources.stones = 199
    expect(spendingPreview(g, price)).toMatchObject({ feeGap: 12, feeRisk: false })
    g.commissions.active = { id: 'one', herb: 'qingling', count: 5, reward: { kind: 'stones', amount: 40 } }
    expect(spendingPreview(g, price)).toMatchObject({ feeGap: 0, feeRisk: false })
    expect(letterFunding(g)).toBeNull()
  })
})

describe('取整方向（economy.md）', () => {
  it('定额折算 ⌊售价÷4⌋ 向下取整', () => {
    expect(convertRate({ id: 'qingling', name: '', price: 5, realm: 0, qi: 1, days: 15, yield: 5, sell: 4, exp: 1, seasons: [] })).toBe(1)
    expect(convertRate({ id: 'ziyun', name: '', price: 40, realm: 2, qi: 2, days: 30, yield: 3, sell: 35, exp: 3, seasons: [] })).toBe(8)
    expect(convertRate({ id: 'longxue', name: '', price: 180, realm: 6, qi: 3, days: 50, yield: 2, sell: 210, exp: 10, seasons: [] })).toBe(52)
    expect(convertRate({ id: 'jiuye', name: '', price: 260, realm: 8, qi: 3, days: 60, yield: 2, sell: 290, exp: 10, seasons: [] })).toBe(72)
  })

  it('练气六层起种子 9 折向上取整；练气一层原价', () => {
    const s = createInitialState(1)
    expect(seedPrice(s, 'ninglu')).toBe(12)
    const six = { ...s, realm: 5 }
    expect(seedPrice(six, 'ninglu')).toBe(Math.ceil(12 * 0.9)) // 11
    const cheap = { ...s, realm: 5 }
    expect(seedPrice(cheap, 'qingling')).toBe(Math.ceil(5 * 0.9)) // 5
  })

  it('行情系数向下取整且最低 1（T57 月度市场事件）', () => {
    // 低行情：坊市淡季全部草 ×0.85
    const s = createInitialState(1)
    s.inventory.qingling = 10
    s.market.current = 'offSeason'
    const r = dispatch(s, { type: 'SELL_HERB', herb: 'qingling', count: 1 })
    expect(r.ok).toBe(true)
    expect(r.state!.resources.stones).toBe(50 + Math.max(1, Math.floor(4 * 0.85))) // 3
    // 高行情：炼丹大会凝露花 ×1.8
    const s2 = createInitialState(1)
    s2.inventory.ninglu = 1
    s2.market.current = 'alchemyFair'
    const r2 = dispatch(s2, { type: 'SELL_HERB', herb: 'ninglu', count: 1 })
    expect(r2.state!.resources.stones).toBe(50 + Math.floor(9 * 1.8)) // 16
    // 未命中草不受事件影响
    const s3 = createInitialState(1)
    s3.inventory.qingling = 1
    s3.market.current = 'alchemyFair'
    const r3 = dispatch(s3, { type: 'SELL_HERB', herb: 'qingling', count: 1 })
    expect(r3.state!.resources.stones).toBe(50 + 4) // 表价
  })

  it('出售数量不足返回 NO_HERB 且资源不变', () => {
    const s = createInitialState(1)
    const r = dispatch(s, { type: 'SELL_HERB', herb: 'qingling', count: 1 })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('NO_HERB')
  })
})

describe('留料清点和欠缴实扣', () => {
  it('普通委托按全仓护仓，清点时单列留料余量，选中预留材料不会再扣一次', () => {
    const g = createInitialState(9)
    g.day = 51
    g.commissions.active = { id: 'one', herb: 'qingling', count: 5, reward: { kind: 'stones', amount: 40 } }
    g.inventory.qingling = 21
    const { free, freeValue, total } = quotaStock(g)
    expect([freeValue, total, quotaReserve(g).usable]).toEqual([16, 21, 21])
    expect(quotaAfterUse(free, { qingling: 1 })).toBe(15)
    applyAction(g, { type: 'SELL_HERB', herb: 'qingling', count: 1 })
    applyAction(g, { type: 'END_DAY' })
    expect(g.inventory.qingling).toBe(19)
    expect(quotaStock(g).freeValue).toBe(14)
    g.inventory.ninglu = 2
    const stock = quotaStock(g)
    expect(quotaAfterUse(stock.free, { qingling: 15 })).toBe(4)
    expect(commissionUse(g, { qingling: 15 })).toBe('青灵草 1 株')
    expect(quotaAfterUse(stock.free, { qingling: 19, ninglu: 1 })).toBe(2)
  })

  it.each([
    [30, 0, 3, 4, 0, 0, 0],
    [60, 0, 0, 0, 0, 0, 1],
    [60, 0, 3, 4, 3, 4, 1],
    [90, 1, 25, 6, 20, 6, 0],
    [90, 1, 3, 50, 3, 10, 0],
  ])('第 %i 日，已欠 %i 次，持有 %i 贡献、%i 灵石', (day, streak, contribution, stones, lost, spent, next) => {
    const g = createInitialState(17)
    g.day = day
    g.phase = 'quota'
    g.month.unpaidStreak = streak
    Object.assign(g.resources, { contribution, stones })
    g.inventory.qingling = 20
    const preview = quotaPenalty(g)
    expect(preview).toMatchObject({ contribution: lost, stones: spent })
    const { state } = dispatch(g, { type: 'QUOTA_RESOLVE', pay: false, plan: { qingling: 15 } })
    expect(state.resources).toMatchObject({ contribution: contribution - lost, stones: stones - spent })
    expect(state.month.unpaidStreak).toBe(next)
    expect(state.inventory.qingling).toBe(20)
    expect(state.month.ledger[0].detail).toContain(preview.debit)
    if (day > 30) expect(state.log.find(row => row.title.includes('月欠缴'))?.text).toBe(preview.debit)
    if (streak) {
      expect(preview.land).toBe('收回 1 号空田')
      expect(state.fields[0].status).toBe('confiscated')
    }
  })

  it('无空田时预览不改随机数，实扣只退所示田的一粒种子，最后一块田不收', () => {
    const g = createInitialState(1)
    g.day = 90
    g.phase = 'quota'
    g.month.unpaidStreak = 1
    for (const f of g.fields) Object.assign(f, {
      status: 'growing', herb: f.id === 2 ? 'ninglu' : 'qingling', progress: 2, curYield: 4, dry: 0, halved: false,
    })
    const before = structuredClone(g)
    const preview = quotaPenalty(g)
    expect(preview.field?.id).toBe(2)
    expect(preview.refund).toBe('ninglu')
    expect(quotaPenalty(g)).toEqual(preview)
    expect(g).toEqual(before)
    const { state } = dispatch(g, { type: 'QUOTA_RESOLVE', pay: false, plan: {} })
    expect(state.fields[1]).toMatchObject({ status: 'confiscated', refundSeed: 'ninglu' })
    expect(state.month.ledger[0].detail).toContain(preview.land)
    expect(state.seeds).toEqual({ ...g.seeds, ninglu: g.seeds.ninglu + 1 })
    g.fields[1].status = g.fields[2].status = 'confiscated'
    expect(quotaPenalty(g).land).toContain('仅剩一块')
    const last = dispatch(g, { type: 'QUOTA_RESOLVE', pay: false, plan: {} }).state
    expect(last.fields).toEqual(g.fields)
    expect(last.seeds).toEqual(g.seeds)
    expect(last.month.unpaidStreak).toBe(0)
  })
})

describe('月末定额与欠缴（economy.md §3.4）', () => {
  // 月末交互前必须先完成当日任务（END_DAY 门控）
  function finishQuiz(s: ReturnType<typeof createInitialState>): ReturnType<typeof createInitialState> {
    s = dispatch(s, { type: 'QUIZ_BEGIN' }).state
    s = dispatch(s, { type: 'QUIZ_LEARNED' }).state
    const session = s.quizDaily.session!
    for (let i = 0; i < 10; i++) {
      s = dispatch(s, { type: 'QUIZ_ANSWER', choice: session.questions[i].opts[0] }).state
      s = dispatch(s, { type: 'QUIZ_NEXT' }).state
    }
    return dispatch(s, { type: 'QUIZ_CONFIRM' }).state
  }

  function atDay30(seed = 5): ReturnType<typeof createInitialState> {
    let s = createInitialState(seed)
    s.day = 30
    s.inventory.qingling = 20
    s = finishQuiz(s)
    return s
  }

  it('足额缴纳：扣库存、贡献 +10、连续欠缴清零、推进到下月', () => {
    let s = atDay30()
    s.month.unpaidStreak = 1
    s = dispatch(s, { type: 'END_DAY' }).state
    expect(s.phase).toBe('quota')
    const r = dispatch(s, { type: 'QUOTA_RESOLVE', pay: true, plan: { qingling: 15 } })
    expect(r.ok).toBe(true)
    expect(r.state!.inventory.qingling).toBe(5)
    expect(r.state!.resources.contribution).toBe(10)
    expect(r.state!.month.unpaidStreak).toBe(0)
    expect(r.state!.day).toBe(31)
    expect(r.state!.phase).toBe('day')
  })

  it('折算不足 15 株时缴纳被拒', () => {
    let s = atDay30()
    s.inventory.qingling = 10
    s = dispatch(s, { type: 'END_DAY' }).state
    const r = dispatch(s, { type: 'QUOTA_RESOLVE', pay: true, plan: { qingling: 10 } })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('NOT_ENOUGH_QUOTA')
  })

  it('折算缴纳支持高阶灵草替代（紫云芝 1 株 = 8 株当量）', () => {
    let s = atDay30()
    s.realm = 2
    s.inventory.ziyun = 2
    s.inventory.qingling = 0
    s = dispatch(s, { type: 'END_DAY' }).state
    const r = dispatch(s, { type: 'QUOTA_RESOLVE', pay: true, plan: { ziyun: 2 } })
    expect(r.ok).toBe(true)
    expect(r.state!.inventory.ziyun).toBe(0)
  })

  it('次月欠缴：贡献 −20 灵石 −10 下限截断；连续两月收回 1 块田（优先空田）', () => {
    let s = atDay30()
    s.month.unpaidStreak = 1
    s.day = 60 // 第 2 月月末（第 60 天）
    // 1 号田有作物，2、3 号空 → 必须优先收空田（progress 3：END_DAY 生长 +1 后 4/5 仍在长）
    s.fields[0].status = 'growing'
    s.fields[0].herb = 'qingling'
    s.fields[0].progress = 3
    s.fields[0].curYield = 5
    s.fields[0].dry = 0
    s.fields[0].halved = false
    s = dispatch(s, { type: 'END_DAY' }).state
    const r = dispatch(s, { type: 'QUOTA_RESOLVE', pay: false, plan: {} })
    expect(r.ok).toBe(true)
    expect(r.state!.resources.contribution).toBe(0) // 0−20 截断
    expect(r.state!.resources.stones).toBe(40) // 50−10
    const conf = r.state!.fields.filter((f) => f.status === 'confiscated')
    expect(conf.length).toBe(1)
    expect(conf[0].id).not.toBe(1) // 不得收有作物的田
    expect(r.state!.fields[0].status).toBe('growing') // 1 号保持
  })

  it('无空田时收回有作物的田并退还种子、当茬清空', () => {
    let s = atDay30()
    s.month.unpaidStreak = 1
    s.day = 60
    for (const f of s.fields) {
      f.status = 'growing'
      f.herb = 'qingling'
      f.progress = 3
      f.curYield = 5
      f.dry = 0
      f.halved = false
    }
    s = dispatch(s, { type: 'END_DAY' }).state
    const r = dispatch(s, { type: 'QUOTA_RESOLVE', pay: false, plan: {} })
    const conf = r.state!.fields.find((f) => f.status === 'confiscated')!
    expect(conf.refundSeed).toBe('qingling')
    expect(r.state!.seeds.qingling).toBe(3 + 1) // 初始 3 + 退还 1
  })

  it('仅剩 1 块田时不收田但仍清零欠缴', () => {
    let s = atDay30()
    s.fields = [s.fields[0]] // 只留 1 块
    s.month.unpaidStreak = 1
    s.day = 60
    s = dispatch(s, { type: 'END_DAY' }).state
    const r = dispatch(s, { type: 'QUOTA_RESOLVE', pay: false, plan: {} })
    expect(r.state!.fields.every((f) => f.status !== 'confiscated')).toBe(true)
    expect(r.state!.month.unpaidStreak).toBe(0)
  })

  it('赎回：100 贡献，田回 empty', () => {
    let s = atDay30()
    s = dispatch(s, { type: 'END_DAY' }).state
    s = dispatch(s, { type: 'QUOTA_RESOLVE', pay: false, plan: {} }).state // 首月免罚但不收田
    // 直接构造被收回田场景
    s.fields[0].status = 'confiscated'
    s.resources.contribution = 150
    const r = dispatch(s, { type: 'RECLAIM', fieldId: 1 })
    expect(r.ok).toBe(true)
    expect(r.state!.resources.contribution).toBe(50)
    expect(r.state!.fields[0].status).toBe('empty')
  })

  it('有被收回田时不可开荒（不可绕过赎回成本）', () => {
    let s = createInitialState(1)
    s.fields[0].status = 'confiscated'
    const r = dispatch(s, { type: 'RECLAIM_LAND' })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('HAS_CONFISCATED')
  })
})

describe('应急领种（economy.md §3.2）', () => {
  it('灵田部分被收回时，仍可在剩余空田领种恢复', () => {
    const s = createInitialState(1)
    s.fields[0].status = 'confiscated'
    s.seeds.qingling = 0
    s.resources.stones = 0
    const r = dispatch(s, { type: 'EMERGENCY_SEED' })
    expect(r.ok).toBe(true)
    expect(r.state.seeds.qingling).toBe(1)
    expect(dispatch(r.state, { type: 'EMERGENCY_SEED' }).ok).toBe(false)
  })

  it('已有作物或没有可用空田时不能领种', () => {
    const s = createInitialState(1)
    s.seeds.qingling = 0
    s.resources.stones = 0
    s.fields[0] = { id: 1, status: 'growing', herb: 'qingling', progress: 0, curYield: 5, dry: 0, halved: false, fertility: 1 }
    expect(dispatch(s, { type: 'EMERGENCY_SEED' }).ok).toBe(false)
    s.fields.forEach((field) => { field.status = 'confiscated' })
    expect(dispatch(s, { type: 'EMERGENCY_SEED' }).ok).toBe(false)
  })

  it('全空田 + 无库存 + 无可种种子 + 买不起最便宜可种种子 → 可领 1 枚青灵草种', () => {
    let s = createInitialState(1)
    s.seeds = { ...s.seeds, qingling: 0, ninglu: 0, ziyun: 0, chisui: 0, longxue: 0, jiuye: 0 }
    s.resources.stones = 4
    const r = dispatch(s, { type: 'EMERGENCY_SEED' })
    expect(r.ok).toBe(true)
    expect(r.state!.seeds.qingling).toBe(1)
  })

  it('只持有高境界种子时仍可领（可种判断只看境界不看灵气）', () => {
    let s = createInitialState(1)
    s.seeds = { ...s.seeds, qingling: 0, ninglu: 0, ziyun: 1, chisui: 0, longxue: 0, jiuye: 0 }
    s.resources.stones = 100 // 买得起青灵草（5 灵石）→ 不满足谓词
    let r = dispatch(s, { type: 'EMERGENCY_SEED' })
    expect(r.ok).toBe(false)
    s.resources.stones = 4 // 买不起才可领
    r = dispatch(s, { type: 'EMERGENCY_SEED' })
    // 练气一层看紫云芝：realm 0 < 2 不可种 → 有可种种子为 false，青灵草 5 > 4 买不起 → 可领
    expect(r.ok).toBe(true)
    expect(r.state!.seeds.qingling).toBe(1)
  })

  it('持有可种种子后不再发种', () => {
    let s = createInitialState(1)
    s.seeds.qingling = 0
    s.seeds.ninglu = 1 // 凝露花练气一层可种
    const r = dispatch(s, { type: 'EMERGENCY_SEED' })
    expect(r.ok).toBe(false)
  })
})

// 固定种子复现性：同种子同动作序列结果一致（architecture.md §6）
describe('可播种随机数', () => {
  it('同种子两局 END_DAY 结果一致', () => {
    const run = (seed: number) => {
      let s = createInitialState(seed)
      s = dispatch(s, { type: 'QUIZ_BEGIN' }).state
      s = dispatch(s, { type: 'QUIZ_LEARNED' }).state
      const q = s.quizDaily.session!
      for (let i = 0; i < 10; i++) {
        s = dispatch(s, { type: 'QUIZ_ANSWER', choice: q.questions[i].meaning }).state
        s = dispatch(s, { type: 'QUIZ_NEXT' }).state
      }
      s = dispatch(s, { type: 'QUIZ_CONFIRM' }).state
      return dispatch(s, { type: 'END_DAY' }).state
    }
    const a = run(99)
    const b = run(99)
    expect(a).toEqual(b)
  })
})

// 珍品架（T64，T61 P0-a 轻量版）：灵石消耗端——策略符箓效果日限、灵石不足拒绝
describe('珍品架', () => {
  it('聚灵符 80 灵石：明日灌注翻倍（同灵泉事件口径）', () => {
    const s = createInitialState(1)
    s.resources.stones = 100
    const r = dispatch(s, { type: 'BUY_CHARM', kind: 'infusion' })
    expect(r.ok).toBe(true)
    expect(r.state!.pendingTomorrow.infusionCharm).toBe(true)
    expect(r.state!.resources.stones).toBe(20)
  })

  it('聚灵符仅次日生效，重复购符和已浇灌后购润土符均不扣款', () => {
    const game = createInitialState(1)
    game.resources.stones = 500
    game.resources.qi = 5
    applyAction(game, { type: 'PLANT', fieldId: 1, herb: 'qingling' })
    expect(applyAction(game, { type: 'BUY_CHARM', kind: 'infusion' }).ok).toBe(true)
    expect(applyAction(game, { type: 'BUY_CHARM', kind: 'infusion' }).reason).toBe('NOT_ELIGIBLE')
    applyAction(game, { type: 'WATER' })
    expect(applyAction(game, { type: 'BUY_CHARM', kind: 'moisten' }).reason).toBe('NOT_ELIGIBLE')
    expect(game.resources.stones).toBe(420)
    applyAction(game, { type: 'IRRIGATE' })
    expect(game.fields[0].progress).toBe(1)
    applyAction(game, { type: 'END_DAY' })
    applyAction(game, { type: 'IRRIGATE' })
    expect(game.fields[0].progress).toBe(4)
    applyAction(game, { type: 'END_DAY' })
    expect(game.pendingTomorrow.infusionDouble).toBeUndefined()
    expect(applyAction(game, { type: 'BUY_CHARM', kind: 'moisten' }).ok).toBe(true)
    expect(applyAction(game, { type: 'BUY_CHARM', kind: 'moisten' }).reason).toBe('NOT_ELIGIBLE')
  })

  it('收获日志和实际出售均按当月行情逐株取整', () => {
    const game = createInitialState(1)
    game.market.current = 'rainySeason'
    game.fields[0] = { id: 1, status: 'mature', herb: 'qingling', progress: 5, curYield: 6, dry: 0, halved: false, fertility: 1 }
    expect(applyAction(game, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
    const count = game.inventory.qingling
    expect(game.log[0].text).toContain(`市值 ≈${count * 3} 灵石`)
    const before = game.resources.stones
    expect(applyAction(game, { type: 'SELL_HERB', herb: 'qingling', count }).ok).toBe(true)
    expect(game.resources.stones - before).toBe(count * 3)
  })

  it('润土符 60 灵石：全田 dry 清零并视同已浇灌；灵石不足拒绝且零副作用', () => {
    const s = createInitialState(1)
    s.resources.stones = 100
    s.resources.qi = 5
    applyAction(s, { type: 'PLANT', fieldId: 1, herb: 'qingling' })
    s.fields[0].dry = 2
    const r = dispatch(s, { type: 'BUY_CHARM', kind: 'moisten' })
    expect(r.ok).toBe(true)
    expect(r.state!.fields[0].dry).toBe(0)
    expect(r.state!.wateredToday).toBe(true)
    expect(r.state!.resources.stones).toBe(40)
    // 不足：拒绝且水语义不生效
    const poor = createInitialState(1)
    poor.resources.qi = 5
    applyAction(poor, { type: 'PLANT', fieldId: 1, herb: 'qingling' })
    poor.fields[0].dry = 2
    const r2 = dispatch(poor, { type: 'BUY_CHARM', kind: 'moisten' })
    expect(r2.reason).toBe('NO_STONES')
    expect(r2.state!.fields[0].dry).toBe(2)
    expect(r2.state!.wateredToday).toBe(false)
  })
})

// 自动预填只给出方案，由玩家确认缴纳。
describe('月末定额自动预填（T88）', () => {
  // 只声明用到的草种，其余按初始 0 库存补齐成完整 inventory
  const inv = (partials: { qingling?: number; ninglu?: number; ziyun?: number; xuanshen?: number }) => {
    const s = createInitialState(1)
    Object.assign(s.inventory, partials)
    return s
  }

  it('库存充足时正好缴足，不多取一株', () => {
    expect(autofillQuotaPlan(inv({ qingling: 20 }))).toEqual({ qingling: 15 })
  })

  it('可以减少低价草，用高价草凑足定额', () => {
    expect(autofillQuotaPlan(inv({ qingling: 10, ziyun: 1 }))).toEqual({ qingling: 7, ziyun: 1 })
    expect(autofillQuotaPlan(inv({ qingling: 4, ninglu: 2, ziyun: 2 }))).toEqual({ qingling: 3, ninglu: 2, ziyun: 1 })
  })

  it('无精确解时优先最小超额，不足时保留最大可缴额', () => {
    expect(autofillQuotaPlan(inv({ qingling: 13, xuanshen: 2 }))).toEqual({ xuanshen: 1 })
    expect(autofillQuotaPlan(inv({ ninglu: 8, xuanshen: 1 }))).toEqual({ ninglu: 8 })
    expect(autofillQuotaPlan(inv({ qingling: 3, ninglu: 2 }))).toEqual({ qingling: 3, ninglu: 2 })
  })

  it('同额优先保留两种委托材料，再按行情降低缴纳损失，预览不动库存', () => {
    const s = inv({ qingling: 15, ninglu: 5, ziyun: 1 })
    s.commissions.active = { id: 'pair', herb: 'qingling', count: 6, extra: { herb: 'ninglu', count: 4 }, reward: { kind: 'stones', amount: 30 } }
    const original = { ...s.inventory }
    expect(autofillQuotaPlan(s)).toEqual({ qingling: 7, ziyun: 1 })
    s.market.current = 'sectPurchase'
    expect(autofillQuotaPlan(s)).toEqual({ qingling: 5, ninglu: 1, ziyun: 1 })
    const free = availableStock(s)
    expect(free).toMatchObject({ qingling: 9, ninglu: 1, ziyun: 1 })
    expect(saleSurplus(free, 'qingling')).toBe(4)
    expect(saleSurplus(free, 'ninglu')).toBe(1)
    expect(saleSurplus(free, 'ziyun')).toBe(0)
    expect(commissionUse(s, autofillQuotaPlan(s))).toBe('')
    expect(commissionUse(s, { qingling: 12, ninglu: 2 })).toBe('青灵草 3 株、凝露花 1 株')
    expect(s.inventory).toEqual(original)
  })

  it('不为保留委托而多缴，原本缺的材料不计入本次占用', () => {
    const s = inv({ qingling: 1, ninglu: 8 })
    s.commissions.active = { id: 'one', herb: 'qingling', count: 4, reward: { kind: 'insight', amount: 30 } }
    const plan = autofillQuotaPlan(s)
    expect(plan).toEqual({ qingling: 1, ninglu: 7 })
    expect(commissionUse(s, plan)).toBe('青灵草 1 株')
    expect(commissionUse(s, { ninglu: 8 })).toBe('')
    expect(saleSurplus(availableStock(s), 'qingling')).toBe(0)
    s.commissions.active = null
    expect(commissionUse(s, plan)).toBe('')
    expect(saleSurplus(availableStock(s), 'qingling')).toBe(1)
  })

  it('正好缴足会动用花材时给出最少超额的留花方案，预填不改库存', () => {
    const s = inv({ ninglu: 8, xuanshen: 1 })
    s.inventory.shuangyue = 1
    s.commissions.active = {
      id: 'fair-55-lantern', herb: 'xiaoguang', count: 2, extra: { herb: 'shuangyue', count: 2 },
      reward: { kind: 'dew', fair: 'lantern', amount: 8, month: 55 },
    }
    const before = structuredClone(s)
    const choices = quotaPrefills(s)
    expect(choices.standard).toEqual({ shuangyue: 1 })
    expect(choices.reserved).toBe('霜月草 1 株')
    expect(choices.keep).toEqual({ ninglu: 8 })
    expect(commissionUse(s, choices.keep!)).toBe('')
    expect(s).toEqual(before)
    s.inventory.shuangyue = 3
    expect(quotaPrefills(s).keep).toBeNull()
    s.inventory.shuangyue = 1
    s.inventory.ninglu = 7
    s.inventory.xuanshen = 0
    expect(quotaPrefills(s).keep).toBeNull()
  })

  it('普通委托也能保留材料，且不会重复预留可自由使用的同名草', () => {
    const s = inv({ qingling: 3, ninglu: 8 })
    s.commissions.active = { id: 'one', herb: 'qingling', count: 3, reward: { kind: 'insight', amount: 30 } }
    expect(quotaPrefills(s).keep).toEqual({ ninglu: 8 })
    s.inventory.qingling++
    expect(quotaPrefills(s)).toMatchObject({ standard: { qingling: 1, ninglu: 7 }, reserved: '', keep: null })
  })

  it('空仓库返回空方案', () => {
    expect(autofillQuotaPlan(inv({}))).toEqual({})
  })
})
