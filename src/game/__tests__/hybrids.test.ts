// 杂交链路专项测试（herb-hybrid.md §6 验证清单第 1 项 + farming-goals.md 玩法规则 4–7）：
// 配方双向匹配、触发三态、首次与后续种子量、图鉴解锁、不双触发、宵光免疫阵法波动、
// 坊市/赠种排除杂交草、杂交草全链路（种/收/卖/定额）、组合委托生成与原子交付
import { describe, expect, it } from 'vitest'
import { applyAction, applyEvent, createInitialState } from '../engine'
import { effDays, hybridForField, hybridSeedCount, plantingQi } from '../farming'
import { EVENTS, HERB_BY_ID, HERBS, HYBRIDS, topRealmSeedHerb } from '../constants'
import { createRng } from '../rng'
import type { Field, GameState, HerbId } from '../types'

// 手工构造田块（纯函数用例）：Field 必填 id/status/fertility，补 herb/progress/curYield 供匹配
function plot(id: number, herb: HerbId, status: Field['status'] = 'mature'): Field {
  return { id, status, fertility: 1, herb, progress: 10, curYield: 2 }
}

// 跳到第 2 月第 1 天并抬境界后月初刷新委托：rollOffers 按刷新时的 realm 取池，
// prepare 在跨月前改档（如准备已解锁且持有的杂交草候选）
function monthStart(seed: number, realm: number, prepare?: (s: GameState) => void): GameState {
  const s = createInitialState(seed)
  s.realm = realm
  prepare?.(s)
  s.day = 30
  s.phase = 'quota'
  applyAction(s, { type: 'QUOTA_RESOLVE', pay: false, plan: {} })
  return s
}

// 幽冥花 × 金铃藤（→ 宵光花）相邻双成熟开局：收获触发用
function paired(seed: number): GameState {
  const s = createInitialState(seed)
  s.realm = 9
  s.resources.qi = 9
  s.seeds.youming = 1
  s.seeds.jinling = 1
  expect(applyAction(s, { type: 'PLANT', fieldId: 1, herb: 'youming' }).ok).toBe(true)
  expect(applyAction(s, { type: 'PLANT', fieldId: 2, herb: 'jinling' }).ok).toBe(true)
  s.fields[0].progress = HERB_BY_ID.youming.days
  s.fields[0].status = 'mature'
  s.fields[1].progress = HERB_BY_ID.jinling.days
  s.fields[1].status = 'mature'
  s.ap = 3
  return s
}

describe('杂交配方匹配（herb-hybrid.md §3.3，纯函数）', () => {
  it('父母无序双向匹配；非配方、同草相邻、不相邻、杂交草自身均不命中（无二级配方）', () => {
    expect(hybridForField([plot(1, 'youming'), plot(2, 'jinling')], 1, true)?.id).toBe('xiaoguang')
    expect(hybridForField([plot(1, 'jinling'), plot(2, 'youming')], 1, true)?.id).toBe('xiaoguang')
    expect(hybridForField([plot(1, 'youming'), plot(2, 'qingling')], 1, true)).toBeUndefined()
    expect(hybridForField([plot(1, 'youming'), plot(2, 'youming')], 1, true)).toBeUndefined() // 同草不融
    expect(hybridForField([plot(1, 'youming'), plot(3, 'jinling')], 1, true)).toBeUndefined() // 非紧邻（id 差 1 口径）
    expect(hybridForField([plot(1, 'xiaoguang'), plot(2, 'jinling')], 1, true)).toBeUndefined()
  })

  it('触发三态：邻株成熟才可触发（收获口径）；生长中仅作预兆展示（matureOnly=false）；空田不命中', () => {
    expect(hybridForField([plot(1, 'youming'), plot(2, 'jinling')], 1, true)?.id).toBe('xiaoguang')
    expect(hybridForField([plot(1, 'youming'), plot(2, 'jinling', 'growing')], 1, true)).toBeUndefined()
    expect(hybridForField([plot(1, 'youming'), plot(2, 'jinling', 'growing')], 1, false)?.id).toBe('xiaoguang')
    expect(hybridForField([plot(1, 'youming'), { id: 2, status: 'empty', fertility: 1 }], 1, false)).toBeUndefined()
  })
})

describe('相融结算（farming.harvest 收获触发）', () => {
  it('首次相融：种子 ×2 并解锁图鉴，日志含词根拆解；先收一方触发后，后收另一方不再触发', () => {
    const s = paired(7)
    expect(applyAction(s, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
    expect(s.seeds.xiaoguang).toBe(2)
    expect(s.codex.xiaoguang.unlocked).toBe(true)
    expect(s.log.find((l) => l.title === '灵植相融 · 宵光花')?.text).toContain('noct-')
    // 1 号田清茬后邻位为空：收 2 号田不触发（天然一次，无需额外状态）
    expect(applyAction(s, { type: 'HARVEST', fieldId: 2 }).ok).toBe(true)
    expect(s.log.filter((l) => l.title?.startsWith('灵植相融'))).toHaveLength(1)
  })

  it('图鉴已解锁后的后续相融：种子 ×1', () => {
    const s = paired(7)
    s.codex.xiaoguang.unlocked = true // 预置已发现（首次 ×2 只看解锁态）
    expect(applyAction(s, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
    expect(s.seeds.xiaoguang).toBe(1)
  })

  it('邻株仍在生长时提前收获不触发（farming-goals.md 玩法规则 1：提前收获则不触发）', () => {
    const s = paired(7)
    s.fields[1].status = 'growing' // 金铃藤未熟
    expect(applyAction(s, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
    expect(s.seeds.xiaoguang).toBe(0)
    expect(s.codex.xiaoguang.unlocked).toBe(false)
    expect(s.log.some((l) => l.title?.startsWith('灵植相融'))).toBe(false)
  })
})

describe('宵光特质（herb-hybrid.md §3.2：唯一新特质机制点）', () => {
  it('阵法波动不回退宵光花进度，其他生长中田照常 −1，日志附注说明', () => {
    const s = createInitialState(3)
    s.realm = 9
    s.resources.qi = 9
    s.seeds.xiaoguang = 1
    expect(applyAction(s, { type: 'PLANT', fieldId: 1, herb: 'xiaoguang' }).ok).toBe(true)
    expect(applyAction(s, { type: 'PLANT', fieldId: 2, herb: 'qingling' }).ok).toBe(true) // 初始种子 3 枚
    s.fields[0].progress = 5
    s.fields[1].progress = 2
    const formation = EVENTS.find((e) => e.id === 'formation')!
    applyEvent(s, formation, createRng(1))
    expect(s.fields[0].progress).toBe(5)
    expect(s.fields[1].progress).toBe(1)
    expect(s.log.find((l) => l.title === '事件 · 阵法波动')?.text).toContain('宵光花免受阵法波动')
  })
})

describe('获取路径排除（herb-hybrid.md §3.4，杂交种只通过相融获得）', () => {
  it('坊市不卖杂交种：BUY_SEED 对五种杂交草全部拒绝且零入账', () => {
    const s = createInitialState(1)
    s.realm = 9
    s.resources.stones = 10000
    for (const h of HERBS.filter((x) => x.hybrid)) {
      expect(applyAction(s, { type: 'BUY_SEED', herb: h.id }).reason).toBe('INVALID_TARGET')
      expect(s.seeds[h.id]).toBe(0)
    }
  })

  it('赠种/秘境最高档解析排除杂交草：realm 9 可赠档为紫金葫芦（realm 8 普通草）', () => {
    expect(topRealmSeedHerb(9).id).toBe('zijinhu')
    expect(topRealmSeedHerb(9).hybrid).toBeFalsy()
    expect(HERB_BY_ID.zijinhu.realm).toBe(8)
  })
})

describe('杂交草全链路（herb-hybrid.md §6：种/收/卖/定额）', () => {
  it('筑基前不可播种；筑基后播种 → 收获入账解锁 → 出售 → 成株按折算缴定额', () => {
    const low = createInitialState(1)
    low.seeds.tianxi = 1
    low.resources.qi = 9
    expect(applyAction(low, { type: 'PLANT', fieldId: 1, herb: 'tianxi' }).reason).toBe('REALM_LOCKED')

    const s = createInitialState(1)
    s.realm = 9
    s.seeds.tianxi = 1
    s.resources.qi = 9
    expect(applyAction(s, { type: 'PLANT', fieldId: 1, herb: 'tianxi' }).ok).toBe(true)
    s.fields[0].progress = HERB_BY_ID.tianxi.days
    s.fields[0].status = 'mature'
    s.fields[0].curYield = 5
    s.ap = 3
    expect(applyAction(s, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
    const got = s.inventory.tianxi
    expect(got).toBeGreaterThanOrEqual(5) // 上品/变异随机加成只多不少
    expect(s.codex.tianxi.unlocked).toBe(true)
    // 出售（无行情事件按表价）；留 2 株缴定额
    expect(applyAction(s, { type: 'SELL_HERB', herb: 'tianxi', count: got - 2 }).ok).toBe(true)
    expect(s.inventory.tianxi).toBe(2)
    expect(s.resources.stones).toBe(50 + (got - 2) * HERB_BY_ID.tianxi.sell)
    // 成株照常计入定额折算：floor(45/4) × 2 = 22 ≥ 15 足额
    s.day = 30
    s.phase = 'quota'
    expect(applyAction(s, { type: 'QUOTA_RESOLVE', pay: true, plan: { tianxi: 2 } }).ok).toBe(true)
    expect(s.inventory.tianxi).toBe(0)
    expect(s.resources.contribution).toBe(10)
    expect(s.month.ledger[0]).toMatchObject({ month: 1, paid: true })
  })
})

describe('筑基育种加成', () => {
  it.each([1799, 1800, 3200])('收获前的修为 %i 决定重复相融种子数量，不重算本次突破', cultivation => {
    const s = createInitialState(1)
    s.realm = 9
    s.cultivation = cultivation
    s.fields = [plot(1, 'tianxin'), plot(2, 'qingling')]
    expect(hybridSeedCount(s, 'tianxi')).toBe(2)
    s.codex.tianxi.unlocked = true
    const expected = cultivation < 1800 ? 1 : 2
    expect(hybridSeedCount(s, 'tianxi')).toBe(expected)
    expect(applyAction(s, { type: 'HARVEST', fieldId: 1 }).ok).toBe(true)
    expect(s.seeds.tianxi).toBe(expected)
    expect(hybridSeedCount(s, 'tianxi')).toBe(2)
  })

  it('圆满后杂交草少耗一点灵气，普通草不变，预览与扣费一致', () => {
    const s = createInitialState(1)
    s.realm = 9
    s.cultivation = 3199
    s.resources.qi = 1
    s.seeds.tianxi = 1
    const action = { type: 'PLANT', fieldId: 1, herb: 'tianxi' } as const
    expect(applyAction(s, action).reason).toBe('NO_QI')
    expect(s.seeds.tianxi).toBe(1)
    s.cultivation++
    expect(plantingQi(s, 'tianxi')).toBe(1)
    expect(plantingQi(s, 'tianxin')).toBe(3)
    expect(applyAction(s, action).ok).toBe(true)
    expect(s.resources.qi).toBe(0)
  })
})

describe('组合委托生成（farming-goals.md 规则 4–6，cultivation-commissions.md §3.1）', () => {
  it('realm 3（有可用父本组合）：第一份恒普通单草，第二份恒父本组合且两草构成配方、id 带配方号', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = monthStart(seed, 3)
      expect(s.commissions.offers).toHaveLength(2)
      const [o1, o2] = s.commissions.offers
      expect(o1.extra).toBeUndefined()
      expect(HERB_BY_ID[o1.herb].hybrid).toBeFalsy()
      expect(o2.extra).toBeDefined()
      const recipe = HYBRIDS.find((r) => r.parents.includes(o2.herb) && r.parents.includes(o2.extra!.herb))
      expect(recipe).toBeTruthy()
      for (const p of recipe!.parents) expect(HERB_BY_ID[p].realm).toBeLessThanOrEqual(3) // 不要求未解锁父本
      expect(o2.id).toBe(`m2-${o2.herb}-${recipe!.id}`)
      expect(o2.count).toBeGreaterThanOrEqual(1)
      expect(o2.extra!.count).toBeGreaterThanOrEqual(1)
      expect(o2.extra!.herb).not.toBe(o2.herb)
    }
  })

  it('realm 1 无可用组合（父本境界不够）：两份均回落普通单草', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = monthStart(seed, 1)
      expect(s.commissions.offers.every((o) => !o.extra)).toBe(true)
    }
  })

  it('realm 9 杂交候选：仅已解锁且持有（种或成株）的杂交草入选，单目标且奖励排除种子档', () => {
    let hybridSeen = false
    let seedRewardSeen = false
    for (let seed = 1; seed <= 80; seed++) {
      const s = monthStart(seed, 9, (g) => {
        g.resources.qi = 9 // 灵气足够时种子档本可出现，隔离 T58 防哑弹干扰
        g.codex.tianxi.unlocked = true
        g.seeds.tianxi = 1
      })
      for (const o of s.commissions.offers) {
        if (HERB_BY_ID[o.herb].hybrid) {
          expect(o.herb).toBe('tianxi') // 未准备的杂交草不得入选
          expect(o.extra).toBeUndefined()
          expect(o.reward.kind).not.toBe('seed')
          hybridSeen = true
        }
        if (o.reward.kind === 'seed') seedRewardSeen = true
      }
    }
    expect(hybridSeen).toBe(true)
    expect(seedRewardSeen).toBe(true) // 普通草的种子奖励照常（排除只针对杂交草）
  })
})

describe('组合委托交付（farming-goals.md 规则 7：原子扣减）', () => {
  it('缺任一目标零副作用；双目标齐备一次性扣减发奖，且不可重复交付', () => {
    const s = monthStart(3, 3) // realm 3 第二份恒为父本组合
    const combo = s.commissions.offers[1]
    expect(combo.extra).toBeDefined()
    expect(applyAction(s, { type: 'COMMISSION_ACCEPT', offerId: combo.id }).ok).toBe(true)
    s.inventory[combo.herb] = combo.count
    s.inventory[combo.extra!.herb] = combo.extra!.count - 1 // 缺第二样
    const before = JSON.stringify(s)
    expect(applyAction(s, { type: 'COMMISSION_DELIVER' }).reason).toBe('NO_HERB')
    expect(JSON.stringify(s)).toBe(before)
    // 补齐后交付：两草同时清零、奖励按类型入账一次
    s.inventory[combo.extra!.herb] = combo.extra!.count
    const resBefore = { ...s.resources }
    const seedsBefore = { ...s.seeds }
    expect(applyAction(s, { type: 'COMMISSION_DELIVER' }).ok).toBe(true)
    expect(s.inventory[combo.herb]).toBe(0)
    expect(s.inventory[combo.extra!.herb]).toBe(0)
    if (combo.reward.kind === 'seed') {
      expect(s.seeds[combo.reward.herb]).toBe(seedsBefore[combo.reward.herb] + combo.reward.amount)
    } else if (combo.reward.kind === 'dew' || combo.reward.kind === 'qi') {
      throw new Error('普通委托不应生成来信或花会')
    } else {
      expect(s.resources[combo.reward.kind]).toBe(resBefore[combo.reward.kind] + combo.reward.amount)
    }
    expect(s.commissions.active).toBeNull()
    expect(applyAction(s, { type: 'COMMISSION_DELIVER' }).reason).toBe('NOT_ELIGIBLE')
  })
})

describe('杂交草数值定位（herb-hybrid.md §3.2：每田每天不低于较贵父母）', () => {
  // 单茬市值 = 当令亩产 × 卖价，再按有效生长期折成每田每天。
  // 当令 +1（全季灵韵不变）、功法 Lv3 起收获 ×1.15 向上取整，与 harvest / seasonAdj 同口径；
  // 不计地力、邻作、上品与变异（对杂交草与父母同向，不影响比较）
  const stonesPerDay = (herb: HerbId, gongfa: number) => {
    const def = HERB_BY_ID[herb]
    const got = Math.ceil(Math.max(1, def.yield + (def.allSeason ? 0 : 1)) * (gongfa >= 3 ? 1.15 : 1))
    return (got * def.sell) / effDays(herb, gongfa)
  }

  // 功法三档覆盖「无加成 / 生长期 −1 / 生长期 −1 且收获 ×1.15」
  it.each(HYBRIDS)('$id 在各功法档位每田每天都不低于较贵父母', ({ id, parents }) => {
    // 较贵父母 = 基础单茬市值（株产 × 卖价）更高的那一株
    const [a, b] = parents
    const pricey = HERB_BY_ID[a].yield * HERB_BY_ID[a].sell >= HERB_BY_ID[b].yield * HERB_BY_ID[b].sell ? a : b
    for (const gongfa of [1, 2, 5]) {
      expect(stonesPerDay(id, gongfa), `${HERB_BY_ID[id].name} 对 ${HERB_BY_ID[pricey].name}（功法 Lv${gongfa}）`).toBeGreaterThanOrEqual(stonesPerDay(pricey, gongfa))
    }
  })
})
