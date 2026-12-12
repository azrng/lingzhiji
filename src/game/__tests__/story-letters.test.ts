import { describe, expect, it } from 'vitest'
import { offerRewardText, snapshot } from '../commissions'
import { MUTATION_STORIES } from '../constants'
import { autofillQuotaPlan, availableStock, scrollUnneeded } from '../economy'
import { applyAction, createInitialState } from '../engine'
import { plantEstimate } from '../farming'
import { applyMigrations, exportCode, importCode, SAVE_VERSION, validate } from '../save'
import { letterDetails, letterOffer, receivedLetters } from '../storyLetters'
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
