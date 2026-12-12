import { describe, expect, it } from 'vitest'
import { createInitialState, dispatch } from '../engine'
import { droughtForecast, fieldEstimate } from '../farming'
import { fieldCare, irrigationPreview, wateringAdvice } from '../fieldCare'
import { journeyGuidance } from '../journey'
import type { Field, HerbId } from '../types'

function growing(herb: HerbId = 'qingling', progress = 2, dry = 2): Partial<Field> {
  return { status: 'growing', herb, progress, dry, halved: false, curYield: 5 }
}

function planted() {
  const game = createInitialState(1)
  Object.assign(game.fields[0], growing())
  return game
}

describe('浇灌与自然过日', () => {
  it('按田合计损失，计入功法与已锁定异株，和日结日志一致', () => {
    const g = planted()
    g.gongfa = 5
    g.fields[0].mutationGuaranteed = true
    Object.assign(g.fields[1], growing('ninglu'))
    Object.assign(g.fields[2], growing('chisui'), { curYield: 4 })
    expect(droughtForecast(g, g.fields[0])).toEqual({ before: 7, after: 5, loss: 2, dueTonight: false })
    expect(fieldCare(g, true).water).toBe('1、3 号田今晚再缺水，预计少收 4 株。可浇灌')
    const { state } = dispatch(g, { type: 'END_DAY' })
    expect(state.fields.map(f => fieldEstimate(f, state.gongfa))).toEqual([5, 6, 3])
    expect(state.log).toContainEqual(expect.objectContaining({ title: '缺水减产', text: '1 号田连续缺水，预计产量 7 → 5 株' }))
    expect(wateringAdvice(state).risks).toEqual([])
  })

  it('先长后判，今晚成熟或只缺一天的田都不计入损失', () => {
    const g = planted()
    g.fields[0].progress = 4
    expect(wateringAdvice(g).note).toContain('预计今晚成熟')
    Object.assign(g.fields[1], growing('qingling', 1, 1))
    expect(wateringAdvice(g)).toEqual({ risks: [], note: '' })
    const { state } = dispatch(g, { type: 'END_DAY' })
    expect(state.fields[0]).toMatchObject({ status: 'mature', curYield: 5, halved: false })
    expect(wateringAdvice(state).risks).toEqual([{ id: 2, loss: 2 }])
  })

  it.each([0, 1])('基础产量为 %i 时不会虚报减产或重复触发', curYield => {
    const g = planted()
    g.fields[0].curYield = curYield
    expect(droughtForecast(g, g.fields[0])).toBeNull()
    const { state } = dispatch(g, { type: 'END_DAY' })
    expect(state.fields[0]).toMatchObject({ curYield, halved: true })
    expect(state.log).toContainEqual(expect.objectContaining({ title: '连续缺水', text: expect.stringContaining('预计产量未变') }))
    expect(wateringAdvice(state).note).toContain('不会再因缺水减产')
  })

  it('喜湿灵植不引导花行动力，仍可先浇灌再播种', () => {
    const g = planted()
    Object.assign(g.fields[0], growing('ninglu', 1, 0))
    g.tutorialDone = true
    expect(journeyGuidance(g).firstJourney?.description).toContain('今天可不浇灌')
    const watered = dispatch(g, { type: 'WATER' }).state
    const plantedLater = dispatch(watered, { type: 'PLANT', herb: 'qingling', fieldId: 2 }).state
    expect(plantedLater.ap).toBe(g.ap - 1)
    expect(wateringAdvice(plantedLater)).toEqual({ risks: [], note: '' })
    expect(dispatch(plantedLater, { type: 'END_DAY' }).state.fields[1].dry).toBe(0)
  })

  it('行动力用尽后只提示可用的护田方式，润土符当日生效', () => {
    const g = planted()
    g.ap = 0
    g.resources.stones = 59
    expect(fieldCare(g, true).water).toContain('加速期间免缺水')
    expect(fieldCare(g, false).water).not.toContain('润土符')
    g.resources.stones++
    expect(fieldCare(g, false).water).toContain('润土符可护田（60 灵石）')
    const { state } = dispatch(g, { type: 'BUY_CHARM', kind: 'moisten' })
    expect(state.resources.stones).toBe(0)
    expect(state.ap).toBe(0)
    expect(fieldCare(state, false).water).toBe('')
    expect(dispatch(state, { type: 'END_DAY' }).state.fields[0]).toMatchObject({ curYield: 5, dry: 0 })
  })
})

describe('灌注与月末抢收', () => {
  it('预演不扣资源、不掷事件。只列新成熟田，能分清先熟和相融', () => {
    const g = planted()
    Object.assign(g.fields[0], growing('ninglu', 5, 0))
    Object.assign(g.fields[1], growing('chisui', 7))
    Object.assign(g.fields[2], growing(), { status: 'mature', progress: 4 })
    g.gongfa = 5
    g.pendingTomorrow.infusionCharm = true
    expect(irrigationPreview(g)).toEqual({ days: 2, mature: [1], hint: '灌注一次可催熟 1 号田，等邻株成熟再收可相融' })
    g.pendingTomorrow.infusionDouble = true
    const before = structuredClone(g)
    expect(fieldCare(g, true).irrigation).toEqual({ days: 4, mature: [1, 2], hint: '灌注一次可催熟 1、2 号田，收获时可相融' })
    expect(g).toEqual(before)
    const { state } = dispatch(g, { type: 'IRRIGATE' })
    expect(state.fields.map(f => f.progress)).toEqual([6, 11, 4])
    expect(state.log[0].text).toContain('1、2 号田成熟')
    expect(state).toMatchObject({ wateredToday: false, rngState: g.rngState, ap: g.ap, resources: { qi: g.resources.qi - 1 } })
  })

  it('无田或灵气不足时没有可用预览，普通灌注不重置缺水', () => {
    expect(fieldCare(createInitialState(1), true).irrigation).toBeNull()
    const g = planted()
    const { state } = dispatch(g, { type: 'IRRIGATE' })
    expect(state.fields[0]).toMatchObject({ progress: 3, dry: 2 })
    expect(fieldCare(state, true)).toMatchObject({ risk: true, irrigation: null })
    expect(dispatch(state, { type: 'IRRIGATE' }).reason).toBe('NO_QI')
  })

  it('结算日按可行的合收方案留行动力，够缴或无法完成时撤销提醒', () => {
    const g = planted()
    g.day = 59
    g.ap = 2
    g.gongfa = 5
    g.inventory.qingling = 3
    Object.assign(g.fields[1], growing())
    Object.assign(g.fields[2], growing('chisui'))
    expect(fieldCare(g, false).reserve).toBe('')
    g.day++
    expect(fieldCare(g, false).reserve).toContain('请留 2 点行动力')
    expect(fieldCare(g, false).water).not.toContain('可浇灌')
    g.ap = 1
    expect(fieldCare(g, false).reserve).toBe('')
    g.inventory.qingling = 9
    expect(fieldCare(g, false).reserve).toContain('请留 1 点行动力')
    g.inventory.qingling = 15
    expect(fieldCare(g, false).reserve).toBe('')
  })
})
