import { describe, expect, it } from 'vitest'
import { createInitialState, dispatch } from '../engine'
import { quotaReserve } from '../economy'
import { accelerationPlan } from '../meditate'
import { deliveryReminder, quotaHarvest, quotaReminder } from '../quotaAdvice'
import { fairOffers } from '../storyLetters'

function lateFair() {
  const g = createInitialState(1)
  g.day = 1710
  g.realm = 9
  g.gongfa = 5
  g.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
  g.storyReplies = [...g.storyArts, ...g.storyArts]
  g.commissions.active = fairOffers(g, 55).find(o => o.id === 'fair-55-dawn')!
  g.resources.qi = 9
  g.inventory.qingling = 13
  g.codex.tianxi.unlocked = true
  Object.assign(g.fields[0], { status: 'growing', herb: 'tianxin', progress: 14, curYield: 2, dry: 0 })
  Object.assign(g.fields[1], { status: 'mature', herb: 'qingling', progress: 4, curYield: 6, dry: 0 })
  return g
}

describe('花会筹备与月末定额', () => {
  it('交付前按扣料后的定额推荐可收的田，交付后能照做，不重复预留花材', () => {
    const g = lateFair()
    const offer = g.commissions.active!
    g.inventory[offer.herb] = offer.count
    g.inventory[offer.extra!.herb] = offer.extra!.count
    g.resources.stones = 1200
    const before = structuredClone(g)
    const hint = deliveryReminder(g)
    expect(hint).toContain('还差 2 当量。先灌注 2 次，即可收 2 号田')
    expect(g).toEqual(before)
    const done = dispatch(g, { type: 'COMMISSION_DELIVER' }).state
    expect(done.commissions.active).toBeNull()
    expect(quotaReminder(done)).toBe(hint)
    const first = dispatch(done, { type: 'IRRIGATE' }).state
    const second = dispatch(first, { type: 'IRRIGATE' }).state
    expect(quotaReserve(dispatch(second, { type: 'HARVEST', fieldId: 2 }).state).total).toBeGreaterThanOrEqual(15)
  })

  it('青灵草先熟，按提示灌注后收获这一田可兼得种子和定额', () => {
    const g = lateFair()
    const before = structuredClone(g)
    expect(quotaReminder(g)).toContain('今天结算，定额还差 2 当量。先灌注 2 次，即可收 2 号田的青灵草补足，同时获得天息草种子')
    expect(g).toEqual(before)
    const first = dispatch(g, { type: 'IRRIGATE' }).state
    expect(quotaReminder(first)).toContain('先灌注 1 次')
    const next = dispatch(first, { type: 'IRRIGATE' }).state
    expect(quotaReminder(next)).toContain('现在可收 2 号田')
    const after = dispatch(next, { type: 'HARVEST', fieldId: 2 }).state
    expect(after.seeds.tianxi).toBeGreaterThan(g.seeds.tianxi)
    expect(quotaReserve(after).usable).toBeGreaterThanOrEqual(15)
    expect(quotaReminder(after)).toBe('')
  })

  it('自然生长、当日翻倍和灵气上限都影响实际可行的次数', () => {
    const g = lateFair()
    g.resources.qi = 1
    expect(quotaReminder(g)).toContain('提前收 2 号田能补足，但会放弃这次相融')
    g.pendingTomorrow.infusionDouble = true
    expect(quotaHarvest(g)).toMatchObject({ field: 2, times: 1, wait: 0 })
    g.pendingTomorrow = { infusionCharm: true }
    expect(quotaReminder(g)).toContain('会放弃这次相融')
    g.day--
    expect(quotaHarvest(g)).toMatchObject({ field: 2, times: 1, wait: 1 })
    expect(quotaReminder(g)).toContain('预计第 30 天收')
    g.day -= 2
    expect(quotaHarvest(g)).toMatchObject({ times: 0, wait: 3 })
  })

  it('有别的收成时不劝拆散父本，也不提前透露未知种名', () => {
    const g = lateFair()
    g.codex.tianxi.unlocked = false
    expect(quotaReminder(g)).toContain('新杂交种')
    g.resources.qi = 0
    Object.assign(g.fields[2], { status: 'mature', herb: 'ninglu', curYield: 3 })
    expect(quotaReminder(g)).toContain('现在可收 3 号田')
    expect(quotaReminder(g)).not.toContain('放弃')
  })

  it('最后一天行动力耗尽或进入清点后不再推荐收获', () => {
    const g = lateFair()
    g.ap = 0
    expect(quotaReminder(g)).toContain('无法再收获')
    g.phase = 'quota'
    expect(quotaReminder(g)).toBe('')
    g.phase = 'day'
    g.day--
    g.fields[0].status = 'mature'
    expect(quotaReminder(g)).toContain('预计第 30 天收')
  })

  it('预留含已有花材和本次收成，不能提前把花材算进余粮', () => {
    const g = lateFair()
    g.fields = [{ id: 1, status: 'mature', herb: 'chilong', fertility: 1, curYield: 1 }]
    expect(quotaHarvest(g)).toBeNull()
    g.inventory.chilong = 1
    expect(quotaReserve(g)).toMatchObject({ total: 95, usable: 13 })
    expect(quotaReminder(g)).toContain('留花后定额还差 2 当量。现在可收 1 号田')
    g.fields = []
    expect(quotaReminder(g)).toContain('先用花材缴纳')
    g.commissions.active = null
    expect(quotaReminder(g)).toBe('')
  })

  it('单田不足时合收补齐，先留足花材，收获一块后按新库存重算', () => {
    let g = lateFair()
    g.inventory.qingling = 0
    g.inventory.chilong = 1
    g.ap = 2
    for (const f of g.fields.slice(0, 2)) {
      Object.assign(f, { status: 'mature', herb: 'ninglu', progress: 6, curYield: 3 })
    }
    const before = structuredClone(g)
    expect(quotaReminder(g)).toContain('今天收 1、2 号田，共需 2 点行动力')
    expect(g).toEqual(before)
    g.ap = 1
    expect(quotaReminder(g)).not.toContain('今天收')
    g.ap = 2
    g = dispatch(g, { type: 'HARVEST', fieldId: 2 }).state
    expect(quotaReminder(g)).toContain('现在可收 1 号田')
    g = dispatch(g, { type: 'HARVEST', fieldId: 1 }).state
    expect(quotaReminder(g)).toBe('')
    expect(quotaReserve(g).usable).toBeGreaterThanOrEqual(15)
    expect(g.inventory.chilong).toBe(1)
  })

  it('两块田收同种花材时只预留一次，避免低估可缴数量', () => {
    const g = lateFair()
    g.inventory.qingling = 0
    for (const f of g.fields.slice(0, 2)) {
      Object.assign(f, { status: 'mature', herb: 'tianxi', progress: 5, curYield: 1 })
    }
    expect(quotaReminder(g)).toContain('今天收 1、2 号田')
    // 低级功法下合收只有两株，都要留给花会。
    g.gongfa = 2
    expect(quotaHarvest(g)).toBeNull()
  })

  it('同一天灌注覆盖多田，今天行动力不足时分两天收获', () => {
    const g = lateFair()
    g.inventory.qingling = 0
    g.day--
    g.ap = 1
    g.resources.qi = 1
    for (const f of g.fields.slice(0, 2)) {
      Object.assign(f, { status: 'growing', herb: 'ninglu', progress: 4, curYield: 3, dry: 0 })
    }
    expect(quotaReminder(g)).toContain('先灌注 1 次，今天收 1 号田，预计第 30 天收 2 号田')
    const ready = dispatch(g, { type: 'IRRIGATE' }).state
    const first = dispatch(ready, { type: 'HARVEST', fieldId: 1 }).state
    const tomorrow = dispatch(first, { type: 'END_DAY' }).state
    expect(quotaReminder(tomorrow)).toContain('现在可收 2 号田')
    expect(quotaReminder(dispatch(tomorrow, { type: 'HARVEST', fieldId: 2 }).state)).toBe('')
  })

  it('最后一天最多收三块，倒推第四块田需要今天催熟', () => {
    const g = lateFair()
    g.day--
    g.ap = 1
    g.inventory.qingling = 0
    g.fields = [1, 2, 3, 4].map(id => ({
      id, status: 'growing', fertility: 1, herb: 'qingling', progress: 3, curYield: 3,
    }))
    expect(quotaReminder(g)).toContain('先灌注 1 次，今天收 1 号田，预计第 30 天收 2、3、4 号田')
    g.ap = 0
    expect(quotaHarvest(g)).toBeNull()
    g.ap = 1
    g.resources.qi = 0
    expect(quotaHarvest(g)).toBeNull()
  })

  it('可用两块普通田时不提议拆散等待相融的父本', () => {
    const g = lateFair()
    g.resources.qi = 0
    g.inventory.qingling = 9
    g.fields.push({ id: 4, status: 'mature', fertility: 1, herb: 'yuejian', curYield: 3 })
    Object.assign(g.fields[2], { status: 'mature', herb: 'yuejian', curYield: 3 })
    expect(quotaReminder(g)).toContain('今天收 3、4 号田')
    expect(quotaReminder(g)).not.toContain('放弃')
  })

  it('等到可收获在第 21 天按留花后的缺口停下，预览与推进后提示一致', () => {
    const g = lateFair()
    g.day = 1700
    g.inventory.chilong = 1
    g.fields[0].progress = 5
    expect(quotaReminder(g)).toBe('')
    const plan = accelerationPlan(g, 'harvest')!
    expect(plan).toMatchObject({ days: 1, reason: '月末将近，留花后定额未足' })
    expect(plan.quotaHint).toContain('留花后定额还差 2 当量')
    expect(quotaReminder(dispatch(g, { type: 'MEDITATE', days: 1 }).state)).toBe(plan.quotaHint)
    g.inventory.qingling = 15
    expect(accelerationPlan(g, 'harvest')!.reason).not.toContain('定额未足')
  })
})
