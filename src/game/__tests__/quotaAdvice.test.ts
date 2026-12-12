import { describe, expect, it } from 'vitest'
import { createInitialState, dispatch } from '../engine'
import { quotaReserve } from '../economy'
import { accelerationPlan } from '../meditate'
import { quotaHarvest, quotaReminder } from '../quotaAdvice'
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
