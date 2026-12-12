import { describe, expect, it } from 'vitest'
import { commissionGaps, fairCropHint, fairCropPlan, fairGapHint, offerRewardText, snapshot } from '../commissions'
import { ENCOUNTER_BY_ID, EVENTS, HERBS, MUTATION_STORIES } from '../constants'
import { createRng } from '../rng'
import { autofillQuotaPlan, availableStock, scrollUnneeded } from '../economy'
import { applyAction, applyEncounter, applyEvent, createInitialState } from '../engine'
import { accelerationBlock, accelerationPlan } from '../meditate'
import { plantEstimate } from '../farming'
import { applyMigrations, exportCode, importCode, SAVE_VERSION, validate } from '../save'
import { journeyGuidance } from '../journey'
import { FAIRS, FAIR_IDS, fairDetails, fairOffers, letterDetails, letterOffer, receivedLetters } from '../storyLetters'
import type { GameState } from '../types'

function master() {
  const g = createInitialState(1)
  Object.assign(g, { day: 31, realm: 9, cultivation: 3300, gongfa: 5, milestoneShown: true })
  g.tribulation.status = 'done'
  g.storyArts = MUTATION_STORIES.map(item => item.art)
  g.resources = { stones: 5000, insight: 100, contribution: 100, qi: 6 }
  for (const entry of Object.values(g.codex)) Object.assign(entry, { unlocked: true, harvested: 20, mutants: 1 })
  g.inventory.qingling = 20
  g.inventory.xiaoguang = 1
  g.inventory.xuanshen = 1
  return g
}

function nextMonth(g: GameState) {
  g.day = Math.ceil(g.day / 30) * 30
  g.phase = 'quota'
  g.inventory.qingling = 20
  expect(applyAction(g, { type: 'QUOTA_RESOLVE', pay: true, plan: { qingling: 15 } }).ok).toBe(true)
}

function accept(g: GameState, offerId = letterOffer(g)!.id) {
  return applyAction(g, { type: 'COMMISSION_ACCEPT', offerId })
}

const deliver = (g: GameState) => applyAction(g, { type: 'COMMISSION_DELIVER' })

describe('山中来信', () => {
  it('从次月且五篇参悟后才可见，不占普通签位、不改随机序列，仍可选普通委托', () => {
    const g = master()
    g.day = 1
    expect(letterOffer(g)).toBeNull()
    nextMonth(g)
    const offer = letterOffer(g)!
    const art = g.storyArts.pop()!
    expect(letterOffer(g)).toBeNull()
    expect(accept(g, offer.id).reason).toBe('INVALID_TARGET')
    g.storyArts.push(art)
    const before = structuredClone(g)
    expect(g.commissions.offers).toHaveLength(2)
    expect(snapshot(g).offers).toEqual([offer, ...before.commissions.offers])
    expect(g).toEqual(before)
    expect(accept(g, g.commissions.offers[0].id).ok).toBe(true)
    expect(accept(g).reason).toBe('NOT_ELIGIBLE')
  })

  it('接信会预留两味灵草，跨月保留原单，未接的旧签失效，放弃不发奖', () => {
    const g = master()
    const original = letterOffer(g)!
    expect(accept(g).ok).toBe(true)
    expect(availableStock(g)).toMatchObject({ xiaoguang: 0, xuanshen: 0 })
    expect(autofillQuotaPlan(g)).toEqual({ qingling: 15 })
    nextMonth(g)
    expect(validate(g)).toBeNull()
    expect(importCode(exportCode(g)).state?.commissions.active).toEqual(original)
    expect(accept(g).reason).toBe('NOT_ELIGIBLE')
    const before = structuredClone(g)
    expect(applyAction(g, { type: 'COMMISSION_ABANDON' }).ok).toBe(true)
    expect(g).toMatchObject({ storyReplies: [], letterDew: 0, resources: before.resources, seeds: before.seeds, inventory: before.inventory })
    expect(availableStock(g).xiaoguang).toBe(1)
    expect(accept(g).reason).toBe('NOT_ELIGIBLE')
    nextMonth(g)
    expect(accept(g, original.id).reason).toBe('INVALID_TARGET')
    expect(deliver(before).ok).toBe(true)
    expect(before.storyReplies).toEqual(['night'])
    expect(accept(before).ok).toBe(true)
    expect(validate(before)).toBeNull()
  })

  it('缺草、灵石或心得均不扣款，缺心得时恰好可补一卷，交付只结算一次', () => {
    const g = master()
    Object.assign(g.resources, { stones: 199, insight: 0 })
    g.inventory.xuanshen = 0
    expect(scrollUnneeded(g)).toBe(true)
    expect(accept(g).ok).toBe(true)
    const reject = (reason: string) => {
      const before = structuredClone(g)
      expect(deliver(g).reason).toBe(reason)
      expect(g).toEqual(before)
    }
    reject('NO_HERB')
    g.inventory.xuanshen = 1
    reject('NO_STONES')
    expect(letterDetails(g, g.commissions.active!)?.missing).toBe('1 灵石、8 心得')
    g.resources.stones = 320
    reject('NO_INSIGHT')
    expect(applyAction(g, { type: 'BUY_SCROLL' }).ok).toBe(true)
    expect(applyAction(g, { type: 'BUY_SCROLL' }).reason).toBe('NOT_ELIGIBLE')
    expect(g.resources).toMatchObject({ stones: 200, insight: 30 })
    expect(g.storyReplies).toEqual([])
    expect(deliver(g).ok).toBe(true)
    expect(g.inventory).toMatchObject({ xiaoguang: 0, xuanshen: 0 })
    expect(g.resources).toMatchObject({ stones: 0, insight: 22 })
    reject('NOT_ELIGIBLE')
    expect(accept(g).reason).toBe('NOT_ELIGIBLE')
  })

  it('送信缺口只推荐能卖的余粮，预留材料和定额后无余粮时给出跨月提示', () => {
    const g = master()
    expect(accept(g).ok).toBe(true)
    g.resources.stones = 190
    g.inventory.qingling = 17
    const tip = () => journeyGuidance(g).tips.find(t => t.id === 'commission')?.text
    expect(tip()).toContain('按现价卖青灵草 2 株可得 8 灵石，还差 2 灵石')
    g.inventory.qingling = 15
    expect(tip()).toContain('暂无余粮，可跨月筹备')
    expect(tip()).not.toContain('可在坊市出售')
    g.resources.stones = 200
    expect(tip()).toContain('可以交付')
  })

  it('按实际空田和灵气余量预览，鹤信返双亲和配草，不直接赠杂交种', () => {
    const g = master()
    const seeds = { ...g.seeds }
    g.fields[0].fertility = 0
    g.fields[1].fertility = 1
    g.fields[2].fertility = 2
    expect(accept(g).ok).toBe(true)
    const reward = offerRewardText(g, g.commissions.active!)
    expect(reward).toContain('灵气 +3 · 灵露 +1 · 1、2 号空田地力 +1')
    expect(deliver(g).ok).toBe(true)
    expect(g.fields.map(f => f.fertility)).toEqual([1, 2, 2])
    expect(g.resources.qi).toBe(9)
    expect(g.letterDew).toBe(1)
    expect(g.seeds).toEqual({ ...seeds, youming: seeds.youming + 1, jinling: seeds.jinling + 1, xuanshen: seeds.xuanshen + 1 })
    expect(g.log.some(l => l.text.includes(reward))).toBe(true)
    nextMonth(g)
    g.fields[0].status = 'growing'
    g.fields[1].status = 'mature'
    g.fields[2].status = 'confiscated'
    for (const f of g.fields) f.fertility = 0
    const offer = letterOffer(g)!
    g.inventory[offer.herb] = g.inventory[offer.extra!.herb] = 1
    g.resources.qi = 9
    expect(accept(g).ok).toBe(true)
    expect(letterDetails(g, offer)).toMatchObject({ lost: 1, balance: '送达后余 4600 灵石、84 心得' })
    expect(offerRewardText(g, offer)).toContain('灵露 +3 · 灵气溢出 1 点 · 暂无可养护的空田')
    expect(deliver(g).ok).toBe(true)
    expect(g.fields.every(f => f.fertility === 0)).toBe(true)
    expect(g.letterDew).toBe(4)
  })

  it('满灵气转存四滴，读档后播种失败不扣，至少留一天成熟，余滴留给下一田', () => {
    const s = master()
    s.resources.qi = 9
    expect(accept(s).ok).toBe(true)
    expect(deliver(s).ok).toBe(true)
    const g = importCode(exportCode(s)).state!
    expect(g.letterDew).toBe(4)
    g.seeds.qingling = 0
    const plant = (fieldId: number) => applyAction(g, { type: 'PLANT', herb: 'qingling', fieldId })
    expect(plant(1).reason).toBe('NO_SEED')
    expect(plantEstimate(g, g.fields[0], 'qingling')).toMatchObject({ dew: 3, days: 1 })
    expect(g.letterDew).toBe(4)
    g.seeds.qingling = 2
    expect(plant(1).ok).toBe(true)
    expect(g.fields[0]).toMatchObject({ status: 'growing', progress: 3 })
    expect(g.letterDew).toBe(1)
    expect(plant(1).ok).toBe(false)
    expect(plant(2).ok).toBe(true)
    expect(g.fields[1].progress).toBe(1)
    expect(g.letterDew).toBe(0)
    expect(applyAction(g, { type: 'END_DAY' }).ok).toBe(true)
    expect(g.fields[0].status).toBe('mature')
    expect(g.fields[1].status).toBe('growing')
  })

  it('即使间隔五个月再接也不会重复，十封各有内容，回访继续给回礼且不挤掉回信', () => {
    const g = master()
    const texts = new Set<string>()
    const illustrations: string[] = []
    for (let n = 0; n <= 10; n++) {
      if (n) {
        nextMonth(g)
        if (n === 1) g.day += 120
      }
      const offer = letterOffer(g)!
      const details = letterDetails(g, offer)!
      expect(details.title).toContain(n < 5 ? '初信' : n < 10 ? '再信' : '回访')
      if (n < 10) {
        expect(offer.count).toBe(n < 5 ? 1 : 2)
        expect(offer.extra!.count).toBe(offer.count)
        texts.add(details.reply!)
        illustrations.push(details.art)
      } else expect(details.reply).toBeUndefined()
      g.inventory[offer.herb] = offer.count
      g.inventory[offer.extra!.herb] = offer.extra!.count
      g.resources.qi = 0
      expect(accept(g).ok).toBe(true)
      expect(validate(g)).toBeNull()
      expect(deliver(g).ok).toBe(true)
      expect(g.resources.qi).toBe(4)
      expect(g.storyReplies).toHaveLength(Math.min(n + 1, 10))
      expect(validate(g)).toBeNull()
    }
    expect(texts.size).toBe(10)
    const restored = importCode(exportCode(g)).state!
    const letters = receivedLetters(restored)
    expect(letters.map(l => l.reply)).toEqual([...texts].reverse())
    expect(letters.map(l => l.art)).toEqual(illustrations.reverse())
    for (const art of g.storyArts) expect(letters.filter(l => l.art === art).map(l => l.number)).toEqual([2, 1])
  })

  it('v19 迁移不补发，拒绝越序回信、非法灵露、伪造材料、月份或回礼', () => {
    const g = master()
    const old = JSON.parse(JSON.stringify(g))
    delete old.storyReplies
    delete old.letterDew
    expect(applyMigrations({ version: 19, savedAt: 1, game: old })).toEqual({ version: SAVE_VERSION, savedAt: 1, game: g })
    expect(validate({ ...g, storyReplies: ['night'] })).toBe('BAD_SHAPE')
    g.day = 361
    for (const storyReplies of [null, ['bad'], ['moon', 'moon'], [...g.storyArts, 'moon', 'moon'], [...g.storyArts, ...g.storyArts, 'night']]) {
      expect(validate({ ...g, storyReplies })).toBe('BAD_SHAPE')
    }
    for (const letterDew of [-1, 0.5, 5]) expect(validate({ ...g, storyReplies: ['night'], letterDew })).toBe('BAD_SHAPE')
    expect(validate({ ...g, letterDew: 1 })).toBe('BAD_SHAPE')
    expect(validate({ ...g, storyReplies: ['moon'], storyArts: ['moon'] })).toBe('BAD_SHAPE')
    expect(accept(g).ok).toBe(true)
    const offer = g.commissions.active!
    for (const patch of [{ count: 2 }, { extra: undefined }, { herb: 'qingling' }, { id: 'bad' },
      { reward: { ...offer.reward, amount: 50 } }, { reward: { ...offer.reward, month: 14 } }, { reward: { kind: 'stones', amount: 2 } }]) {
      expect(validate({ ...g, commissions: { ...g.commissions, active: { ...offer, ...patch } } })).toBe('BAD_SHAPE')
    }
    g.commissions.acceptedThisMonth = false
    expect(validate(g)).toBe('BAD_SHAPE')
  })
})

function collector() {
  const g = master()
  g.day = 331
  g.storyReplies = [...g.storyArts, ...g.storyArts]
  g.resources.insight = 0
  g.inventory.xiaoguang = g.inventory.shuangyue = 2
  g.letterDew = 3
  return g
}

describe('山中花会', () => {
  it('满十封才有十组搭配，不影响回访和普通抽签，首次推荐优先考虑备齐的花', () => {
    const g = collector()
    const before = structuredClone(g)
    const fairs = fairOffers(g)
    const pairs = fairs.map(o => [o.herb, o.extra!.herb].sort().join('-'))
    expect(new Set(pairs).size).toBe(10)
    for (const { herbs } of MUTATION_STORIES) expect(pairs.filter(p => p.split('-').includes(herbs[0]))).toHaveLength(4)
    expect(fairDetails(g, fairs[0])).toMatchObject({ title: '一河灯火', missing: '', price: 1200, balance: 3800, dew: 5 })
    expect(snapshot(g).offers).toContainEqual(letterOffer(g))
    expect(journeyGuidance(g).tips.some(t => t.action === '查看花会')).toBe(true)
    expect(g).toEqual(before)
    g.inventory.xiaoguang = 0
    g.inventory.chilong = 2
    expect(fairDetails(g, fairOffers(g)[0])?.title).toBe('换船一夜')
    g.storyReplies.pop()
    expect(fairOffers(g)).toEqual([])
    expect(accept(g, fairs[0].id).reason).toBe('INVALID_TARGET')
  })

  it('选题与接取共用在田、库存和种子提示，预计足量也要先收获', () => {
    const g = collector()
    const offer = fairOffers(g).find(o => o.reward.kind === 'dew' && o.reward.fair === 'dawn')!
    Object.assign(g.fields[0], { herb: 'tianxi', status: 'growing', curYield: 3, progress: 3 })
    g.seeds.chilong = 2
    const before = structuredClone(g)
    const gaps = commissionGaps(g, offer)
    expect(gaps.map(gap => fairGapHint(g, gap))).toEqual(['田中预计 4 株，首批还需 2 天', '有种子 2 粒待播'])
    expect(g).toEqual(before)
    expect(accept(g, offer.id).ok).toBe(true)
    expect(commissionGaps(g)).toEqual(gaps)
    g.fields[0].status = 'mature'
    g.inventory.chilong = 2
    expect(fairGapHint(g, commissionGaps(g)[0])).toContain('1 号田可收')
    expect(deliver(g).reason).toBe('NO_HERB')
    expect(g.resources.stones).toBe(5000)
  })

  it('加速后同熟时区分需补种的父本和普通田，按入账灵气提示缺口', () => {
    const g = collector()
    g.inventory.shuangyue = 0
    g.resources.qi = 0
    g.meditationDays = 2
    expect(accept(g, fairOffers(g)[0].id).ok).toBe(true)
    Object.assign(g.fields[0], { herb: 'yuejian', status: 'growing', curYield: 4, progress: 4, dry: 0, halved: false })
    Object.assign(g.fields[2], { herb: 'qingling', status: 'growing', curYield: 4, progress: 3, dry: 0, halved: false })
    expect(commissionGaps(g)[0].hint).toContain('还缺 2 灵气')
    const before = structuredClone(g)
    for (const mode of ['short', 'harvest'] as const) {
      expect(accelerationPlan(g, mode)).toMatchObject({
        days: 1, qiGain: 2, ready: [1, 3], collect: [3], waiting: [],
        keepHints: ['留住 1 号田，在 2 号田补种雪芯兰（买种需 27 灵石）'],
      })
    }
    expect(g).toEqual(before)
    expect(applyAction(g, { type: 'MEDITATE', days: 1 }).ok).toBe(true)
    expect(accelerationBlock(g)).toContain('1 号田已熟，可先补种相邻灵植，3 号田可收获')
    expect(commissionGaps(g)[0].hint).not.toContain('还缺')
    expect(applyAction(g, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
  })

  it('父本在相邻田里时，区分等待同熟和可取种', () => {
    const g = collector()
    g.inventory.shuangyue = 0
    const offer = fairOffers(g)[0]
    const hint = () => fairGapHint(g, commissionGaps(g, offer)[0])
    expect(hint()).toContain('月见蔓与雪芯兰相邻同熟')
    Object.assign(g.fields[0], { herb: 'yuejian', status: 'mature' })
    Object.assign(g.fields[1], { herb: 'xuexin', status: 'growing' })
    expect(hint()).toContain('等 1、2 号田都成熟')
    g.fields[1].status = 'mature'
    expect(hint()).toContain('1、2 号田都已成熟，收一株取种')
  })

  it('再信同时要父本时先留株补种，等相融再收，并尊重行动力', () => {
    const g = master()
    g.day = 211
    g.storyReplies = [...g.storyArts]
    expect(accept(g).ok).toBe(true)
    Object.assign(g.fields[0], { herb: 'yuejian', status: 'mature', curYield: 4, progress: 5, dry: 0, halved: false })
    const hints = () => commissionGaps(g).map(gap => fairGapHint(g, gap))
    const tip = () => journeyGuidance(g).tips.find(t => t.id === 'commission')!.text
    const before = structuredClone(g)
    expect(hints()[0]).toContain('留住 1 号田，在 2 号田补种雪芯兰（买种需 27 灵石）')
    expect(hints()[1]).toContain('1 号田已熟，可留作相融')
    expect(tip()).toContain(hints()[0])
    expect(accelerationBlock(g)).toContain('可先补种')
    expect(g).toEqual(before)
    g.resources.stones = 25
    g.resources.qi = 1
    expect(hints()[0]).toContain('买种还差 2 灵石，还缺 1 灵气')
    g.seeds.xuexin = 1
    g.resources.qi = 3
    expect(tip()).toContain('已有种子')
    expect(applyAction(g, { type: 'PLANT', fieldId: 2, herb: 'xuexin' }).ok).toBe(true)
    expect(accelerationBlock(g)).toBeNull()
    expect(hints()[0]).toContain('约 8 天后收一株取种')
    expect(hints()[1]).toContain('等邻株成熟再收')
    g.fields[1].status = 'mature'
    g.ap = 0
    expect(hints().every(text => text.includes('行动力恢复后'))).toBe(true)
    expect(tip()).toContain('行动力恢复后')
    g.ap = 1
    expect(hints()[1]).toContain('1 号田可收')
    expect(applyAction(g, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
    expect(g.seeds.shuangyue).toBe(3)
    expect(hints()).toEqual(['有种子 3 粒待播'])
    expect(tip()).toContain('已有霜月草种子 3 粒，播种还缺 1 灵气')
    expect(tip()).not.toContain('取种')
  })

  it('两组花材先提示可配对的邻田，已配对后优先能取种的一组', () => {
    const g = collector()
    g.inventory.xiaoguang = g.inventory.shuangyue = 0
    const lantern = fairOffers(g).find(o => o.reward.kind === 'dew' && o.reward.fair === 'lantern')!
    expect(accept(g, lantern.id).ok).toBe(true)
    Object.assign(g.fields[0], { herb: 'yuejian', status: 'growing', progress: 2 })
    g.fields.push({ id: 4, status: 'empty', fertility: 1 })
    const tip = () => journeyGuidance(g).tips.find(t => t.id === 'commission')!.text
    expect(tip()).toContain('2 号田补种雪芯兰')
    Object.assign(g.fields[1], { herb: 'xuexin', status: 'growing', progress: 7 })
    expect(tip()).toContain('幽冥花与金铃藤')
    Object.assign(g.fields[2], { herb: 'youming', status: 'growing', progress: 0 })
    Object.assign(g.fields[3], { herb: 'jinling', status: 'growing', progress: 0 })
    g.fields[0].status = g.fields[1].status = 'mature'
    expect(tip()).toContain('1、2 号田都已成熟，收一株取种')
    expect(commissionGaps(g).map(gap => gap.source?.kind)).toEqual(['paired', 'paired'])
    expect(deliver(g).reason).toBe('NO_HERB')
  })

  it('两组共用一块空田时优先已有种子，能错开田号则同时保留两组', () => {
    const g = collector()
    g.inventory.xiaoguang = g.inventory.shuangyue = 0
    const lantern = fairOffers(g).find(o => o.reward.kind === 'dew' && o.reward.fair === 'lantern')!
    expect(accept(g, lantern.id).ok).toBe(true)
    Object.assign(g.fields[0], { herb: 'youming', status: 'growing' })
    Object.assign(g.fields[2], { herb: 'yuejian', status: 'growing' })
    g.seeds.xuexin = 1
    const hints = () => commissionGaps(g).map(gap => fairGapHint(g, gap))
    const before = structuredClone(g)
    expect(hints()[0]).toContain('备选 · 2 号田也可改种金铃藤')
    expect(hints()[1]).toContain('2 号田补种雪芯兰（已有种子）')
    expect(journeyGuidance(g).tips[0].text).toContain('补种雪芯兰')
    expect(g).toEqual(before)
    g.fields.push({ id: 4, status: 'empty', fertility: 1 })
    expect(hints()[0]).toContain('2 号田补种金铃藤')
    expect(hints()[1]).toContain('4 号田补种雪芯兰')
    expect(hints().join('')).not.toContain('备选')
    g.fields.pop()
    expect(applyAction(g, { type: 'PLANT', fieldId: 2, herb: 'xuexin' }).ok).toBe(true)
    expect(journeyGuidance(g).tips[0].text).toContain('等 2、3 号田都成熟')
  })

  it('同一配方多块田优先共同成熟最早的一对，减产、断邻、收获后即时重算', () => {
    const g = collector()
    g.inventory.shuangyue = 0
    expect(accept(g, fairOffers(g)[0].id).ok).toBe(true)
    Object.assign(g.fields[0], { herb: 'yuejian', status: 'growing', progress: 0 })
    Object.assign(g.fields[1], { herb: 'xuexin', status: 'growing', progress: 6 })
    Object.assign(g.fields[2], { herb: 'yuejian', status: 'growing', progress: 4 })
    const gap = () => commissionGaps(g)[0]
    expect(fairGapHint(g, gap())).toContain('等 2、3 号田都成熟，约 2 天')
    g.fields[1] = { id: 2, status: 'confiscated', fertility: 1 }
    expect(gap().source).toMatchObject({ kind: 'start', plots: [] })
    g.fields[0] = { id: 1, status: 'empty', fertility: 1 }
    g.fields[2] = { id: 3, status: 'empty', fertility: 1 }
    g.fields.push({ id: 4, status: 'empty', fertility: 1 })
    expect(gap().source).toMatchObject({ kind: 'start', plots: [3, 4] })
    Object.assign(g.fields[0], { herb: 'shuangyue', status: 'growing', curYield: 2 })
    expect(gap().source).toBeUndefined()
    g.fields[0].curYield = 0
    expect(gap().source?.kind).toBe('start')
    g.seeds.shuangyue = 1
    expect(gap().source).toBeUndefined()
  })

  it('筹办期间灵雀与散修只取多余的花，跨月护仓另留定额，放弃后解除预留', () => {
    const g = collector()
    g.inventory.qingling = g.inventory.xuanshen = 0
    const bird = EVENTS.find(e => e.id === 'bird')!
    const rng = createRng(1)
    expect(accept(g, fairOffers(g)[0].id).ok).toBe(true)
    const reserved = { ...g.inventory }
    expect(applyEvent(g, bird, rng)).toContain('花会预留')
    expect(applyEncounter(g, ENCOUNTER_BY_ID.wandererTrade, rng)).toContain('花会预留')
    expect(g.inventory).toEqual(reserved)
    expect(rng.state()).toBe(1)
    g.inventory.xiaoguang++
    applyEvent(g, bird, rng)
    expect(g.inventory).toEqual(reserved)
    g.inventory.shuangyue--
    expect(applyEncounter(g, ENCOUNTER_BY_ID.wandererTrade, rng)).toContain('花会预留')
    g.inventory.shuangyue++
    g.inventory.qingling = 16
    g.day = 351
    applyEvent(g, bird, rng)
    expect(g.inventory).toEqual({ ...reserved, qingling: 15 })
    expect(applyEncounter(g, ENCOUNTER_BY_ID.wandererTrade, rng)).toContain('护仓')
    g.day = 360
    g.phase = 'quota'
    expect(applyAction(g, { type: 'QUOTA_RESOLVE', pay: true, plan: { qingling: 15 } }).ok).toBe(true)
    expect(g.inventory).toEqual(reserved)
    expect(applyEvent(g, bird, rng)).toContain('花会预留')
    expect(applyAction(g, { type: 'COMMISSION_ABANDON' }).ok).toBe(true)
    applyEvent(g, bird, rng)
    expect(g.inventory.xiaoguang + g.inventory.shuangyue).toBe(3)
  })

  it('十个主题都有各自的重逢后续，中途重办不提前解锁尾声', () => {
    expect(new Set(Object.values(FAIRS).flatMap(f => [f.text, f.reunion])).size).toBe(20)
    const g = collector()
    g.day = 661
    g.storyFairs = FAIR_IDS.slice(0, -1)
    g.letterDew = 8
    const [last, ...replays] = fairOffers(g)
    expect(fairDetails(g, last)?.finale).toBe(true)
    for (const offer of replays) {
      const s = structuredClone(g)
      const info = fairDetails(s, offer)!
      expect(info).toMatchObject({ repeat: true, finale: false, dew: 0 })
      s.inventory[offer.herb] = s.inventory[offer.extra!.herb] = 2
      expect(accept(s, offer.id).ok).toBe(true)
      expect(s.log.some(entry => entry.text === info.story)).toBe(false)
      expect(deliver(s).ok).toBe(true)
      expect(s.log[0].text).toBe(FAIRS[info.fair].reunion)
      expect(s.storyFairs).toEqual(g.storyFairs)
      expect(s.letterDew).toBe(8)
      expect(s.resources.stones).toBe(3400)
    }
  })

  it('切换月份前已选定的主题和两组父本提示保留，放弃不结算，过期编号失效', () => {
    const g = collector()
    const offer = fairOffers(g).find(o => o.reward.kind === 'dew' && o.reward.fair === 'dawn')!
    expect(accept(g, offer.id).ok).toBe(true)
    expect(commissionGaps(g).map(x => x.parents)).toEqual([['tianxin', 'qingling'], ['longxue', 'zhuguo']])
    expect(accept(g).ok).toBe(false)
    nextMonth(g)
    const restored = importCode(exportCode(g)).state!
    expect(restored.commissions.active).toEqual(offer)
    expect(accept(restored, fairOffers(restored)[0].id).ok).toBe(false)
    const before = structuredClone(restored)
    expect(applyAction(restored, { type: 'COMMISSION_ABANDON' }).ok).toBe(true)
    expect(restored).toMatchObject({ storyFairs: [], resources: before.resources, inventory: before.inventory, letterDew: 3 })
    expect(accept(restored).reason).toBe('NOT_ELIGIBLE')
    nextMonth(restored)
    expect(accept(restored, offer.id).reason).toBe('INVALID_TARGET')
    g.inventory.tianxi = g.inventory.chilong = 2
    expect(deliver(g).ok).toBe(true)
    expect(g.storyFairs).toEqual(['dawn'])
    expect(accept(g).ok).toBe(true)
    expect(validate(g)).toBeNull()
  })

  it('小额缺口优先利用已有种子和灵露，播种后等收获，入仓才建议卖出', () => {
    const g = collector()
    g.day = 361
    g.inventory.xuanshen = 0
    g.inventory.qingling = 15
    g.resources.stones = 1190
    g.seeds.qingling = 1
    g.market.current = 'sectPurchase'
    const offer = fairOffers(g)[0]
    expect(fairCropPlan(g)).toBeNull()
    expect(accept(g, offer.id).ok).toBe(true)
    const before = structuredClone(g)
    expect(fairCropPlan(g)).toMatchObject({ kind: 'plant', fieldId: 1, herb: 'qingling', days: 1, cost: 0, count: 2, gain: 12 })
    expect(journeyGuidance(g).tips.some(t => t.text.includes('已有种子，约 1 天成熟'))).toBe(true)
    expect(g).toEqual(before)
    expect(applyAction(g, { type: 'PLANT', fieldId: 1, herb: 'qingling' }).ok).toBe(true)
    expect(fairCropPlan(g, g.fields[1])).toMatchObject({ kind: 'harvest', fieldId: 1, count: 2, ready: false })
    expect(fairDetails(g, offer)?.sale).toBeNull()
    expect(applyAction(g, { type: 'END_DAY' }).ok).toBe(true)
    expect(fairCropHint(g)).toContain('青灵草已成熟')
    expect(applyAction(g, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
    expect(fairCropPlan(g)).toBeNull()
    expect(fairDetails(g, offer)?.sale).toMatchObject({ id: 'qingling', count: 2, value: 12 })
  })

  it('买种筹款计算本田可卖株数，扣种价并留出定额，灵气不足或买不起时不催种', () => {
    const g = collector()
    g.day = 361
    g.resources.stones = 500
    g.inventory.xuanshen = 0
    g.inventory.qingling = 12
    g.resources.qi = 1
    g.seeds.qingling = 0
    g.fields[1].fertility = 2
    expect(accept(g, fairOffers(g)[0].id).ok).toBe(true)
    expect(fairCropPlan(g, g.fields[1])).toMatchObject({ herb: 'qingling', days: 1, count: 6, cost: 5, gain: 19 })
    g.resources.stones = 0
    for (const h of HERBS) g.seeds[h.id] = 0
    expect(fairCropPlan(g)).toBeNull()
    g.seeds.qingling = 1
    expect(fairCropPlan(g)).toMatchObject({ herb: 'qingling', cost: 0, count: 6, gain: 24 })
    g.resources.qi = 0
    expect(fairCropPlan(g)).toBeNull()
  })

  it('加速落在月末时先缴纳本月定额，再估算收成可卖的部分', () => {
    const g = collector()
    g.day = 388
    g.resources.stones = 1190
    g.inventory.xuanshen = 0
    g.inventory.qingling = 15
    g.seeds.qingling = 1
    g.market.current = 'sectPurchase'
    expect(accept(g, fairOffers(g)[0].id).ok).toBe(true)
    expect(fairCropPlan(g)).toMatchObject({ herb: 'qingling', days: 1, count: 2 })
    g.day = 389
    // 当天播青灵草，次日加速结束已进入定额结算，这一茬不够下月留足 15 株再出售。
    expect(fairCropPlan(g)?.herb).not.toBe('qingling')
    g.inventory.qingling = 14
    expect(fairCropPlan(g)).toBeNull()
    g.inventory.qingling = 15
    Object.assign(g.fields[0], { status: 'growing', progress: 3, herb: 'qingling', curYield: 6 })
    expect(fairCropPlan(g)?.kind).not.toBe('harvest')
    g.fields[0].status = 'mature'
    expect(fairCropPlan(g)).toMatchObject({ kind: 'harvest', ready: true, count: 2 })
  })

  it('先备花再筹款，田中杂交草只计算补齐材料后的余量', () => {
    const g = collector()
    g.inventory.xuanshen = 0
    g.inventory.qingling = 15
    g.resources.stones = 1100
    const offer = fairOffers(g)[0]
    expect(accept(g, offer.id).ok).toBe(true)
    g.inventory.xiaoguang = 0
    expect(fairCropPlan(g)).toBeNull()
    Object.assign(g.fields[0], { herb: 'xiaoguang', status: 'mature', curYield: 1 })
    expect(fairCropPlan(g)?.kind).toBe('plant')
    g.fields[0].curYield = 2
    expect(fairCropPlan(g)).toMatchObject({ kind: 'harvest', fieldId: 1, herb: 'xiaoguang', count: 1 })
    g.resources.stones = 1200
    expect(fairCropPlan(g)).toBeNull()
    expect(fairCropHint(g)).toBe('')
  })

  it('费用提示按现价计算一笔真实可卖的余量，预览也留出两种花和月末定额', () => {
    const g = collector()
    const offer = fairOffers(g)[0]
    g.inventory.xuanshen = 0
    g.inventory.qingling = 15
    g.resources.stones = 1190
    const hint = () => fairDetails(g, offer)!.funding
    expect(hint()).toContain('暂无余粮')
    g.inventory.qingling += 2
    expect(hint()).toContain('卖青灵草 2 株可得 8 灵石，还差 2 灵石')
    expect(accept(g, offer.id).ok).toBe(true)
    g.market.current = 'sectPurchase'
    const before = structuredClone(g)
    expect(hint()).toContain('卖青灵草 2 株可得 12 灵石。')
    expect(journeyGuidance(g).tips.find(t => t.id === 'commission')?.text).toContain(hint())
    expect(g).toEqual(before)
    expect(applyAction(g, { type: 'SELL_HERB', herb: 'qingling', count: 2 }).ok).toBe(true)
    expect(hint()).toBe('')
    expect(deliver(g).ok).toBe(true)
    expect(g.resources.stones).toBe(2)
    expect(g.inventory.qingling).toBe(15)
  })

  it('锁定两种花的余量，缺料、缺钱或处于月末时无扣费或奖励', () => {
    const g = collector()
    expect(accept(g, fairOffers(g)[0].id).ok).toBe(true)
    expect(availableStock(g)).toMatchObject({ xiaoguang: 0, shuangyue: 0 })
    expect(autofillQuotaPlan(g)).toEqual({ qingling: 15 })
    expect(scrollUnneeded(g)).toBe(true)
    const reject = (reason: string) => {
      const before = structuredClone(g)
      expect(deliver(g).reason).toBe(reason)
      expect(g).toEqual(before)
    }
    g.inventory.xiaoguang--
    reject('NO_HERB')
    g.inventory.xiaoguang++
    g.inventory.shuangyue--
    reject('NO_HERB')
    g.inventory.shuangyue++
    g.resources.stones = 1199
    expect(journeyGuidance(g).tips.some(t => t.text.includes('举办还差 1 灵石'))).toBe(true)
    reject('NO_STONES')
    g.resources.stones++
    g.phase = 'quota'
    reject('INVALID_TARGET')
    g.phase = 'day'
    expect(deliver(g).ok).toBe(true)
    expect(g.resources.stones).toBe(0)
    reject('NOT_ELIGIBLE')
  })

  it('首场提高容量并返还四种父本，跨月回访仍按四点灵气和新容量结算', () => {
    const g = collector()
    const offer = fairOffers(g)[0]
    const before = structuredClone(g)
    expect(accept(g, offer.id).ok).toBe(true)
    expect(offerRewardText(g, offer)).toContain('灵露上限升至 8 滴 · 灵露 +5')
    expect(deliver(g).ok).toBe(true)
    expect(g).toMatchObject({
      letterDew: 8, storyFairs: ['lantern'], storyReplies: before.storyReplies,
      resources: { ...before.resources, stones: 3800 }, inventory: { xiaoguang: 0, shuangyue: 0 },
      ap: before.ap, rngState: before.rngState, fields: before.fields,
    })
    const seeds = { ...before.seeds }
    for (const h of ['youming', 'jinling', 'yuejian', 'xuexin'] as const) seeds[h]++
    expect(g.seeds).toEqual(seeds)
    expect(g.log.some(entry => entry.text === FAIRS.lantern.text)).toBe(true)
    nextMonth(g)
    g.seeds.qingling = 1
    expect(applyAction(g, { type: 'PLANT', fieldId: 1, herb: 'qingling' }).ok).toBe(true)
    expect(g.letterDew).toBe(5)
    const visit = letterOffer(g)!
    g.resources.qi = 9
    g.resources.insight = 8
    g.inventory[visit.herb] = g.inventory[visit.extra!.herb] = 2
    expect(accept(g).ok).toBe(true)
    expect(letterDetails(g, visit)?.dew).toBe(3)
    expect(deliver(g).ok).toBe(true)
    expect(g.letterDew).toBe(8)
    expect(validate(g)).toBeNull()
  })

  it('已办的主题可重办，未办的排在前面，集齐十场后不再提示', () => {
    const g = collector()
    g.resources.stones = 23000
    for (let n = 0; n < 10; n++) {
      const offer = fairOffers(g)[0]
      expect(fairDetails(g, offer)).toMatchObject({ repeat: false, price: n ? 2200 : 1200 })
      g.inventory[offer.herb] = g.inventory[offer.extra!.herb] = 2
      expect(accept(g, offer.id).ok).toBe(true)
      expect(validate(g)).toBeNull()
      expect(deliver(g).ok).toBe(true)
      expect(g.storyFairs).toHaveLength(n + 1)
      nextMonth(g)
    }
    expect(g.resources.stones).toBe(2000)
    expect(journeyGuidance(g).tips.some(t => t.action === '查看花会')).toBe(false)
    const replay = fairOffers(g)[0]
    expect(fairDetails(g, replay)).toMatchObject({ repeat: true, price: 1600, dew: 0 })
    g.inventory[replay.herb] = g.inventory[replay.extra!.herb] = 2
    expect(accept(g, replay.id).ok).toBe(true)
    const past = [...g.storyFairs]
    expect(deliver(g).ok).toBe(true)
    expect(g.resources.stones).toBe(400)
    expect(g.storyFairs).toEqual(past)
    expect(g.log[0].text).toBe(fairDetails(g, replay)!.story)
    expect(importCode(exportCode(g)).state).toEqual(g)
  })

  it('v20 的在途回访照常迁移，拒绝无资格、越界和伪造的花会记录', () => {
    const g = collector()
    expect(accept(g).ok).toBe(true)
    const old = JSON.parse(JSON.stringify(g))
    delete old.storyFairs
    const upgraded = applyMigrations({ version: 20, savedAt: 1, game: old })
    expect(upgraded.game).toEqual(g)
    expect(validate(upgraded.game)).toBeNull()
    const s = collector()
    expect(validate({ ...s, storyFairs: ['lantern'] })).toBe('BAD_SHAPE')
    s.day = 631
    for (const storyFairs of [null, [0], ['unknown'], ['lantern', 'lantern'], ['toString']]) {
      expect(validate({ ...s, storyFairs })).toBe('BAD_SHAPE')
    }
    expect(validate({ ...s, storyReplies: s.storyArts, storyFairs: ['lantern'] })).toBe('BAD_SHAPE')
    expect(validate({ ...s, storyFairs: ['lantern'], letterDew: 9 })).toBe('BAD_SHAPE')
    expect(validate({ ...s, letterDew: 5 })).toBe('BAD_SHAPE')
    const offer = fairOffers(s)[0]
    expect(accept(s, offer.id).ok).toBe(true)
    for (const patch of [{ count: 1 }, { extra: undefined }, { herb: 'qingling' }, { id: 'bad' },
      { reward: { ...offer.reward, fair: 'post' } }, { reward: { ...offer.reward, month: 1 } },
      { reward: { ...offer.reward, amount: 80 } }, { reward: { kind: 'stones', amount: 2 } }]) {
      expect(validate({ ...s, commissions: { ...s.commissions, active: { ...offer, ...patch } } })).toBe('BAD_SHAPE')
    }
  })
})
