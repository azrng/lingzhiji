import { describe, expect, it } from 'vitest'
import { gainCultivation, realmProgress } from '../progression'
import { brew, brewDays, brewPreview, canBrew, defaultAlchemy, materialsText } from '../alchemy'
import { quotaReserve } from '../economy'
import { fairOffers, letterOffer } from '../storyLetters'
import { ELIXIRS } from '../constants'
import { applyAction, createInitialState, runMeditationBatch } from '../engine'
import { applyMigrations, SAVE_VERSION, validate, type SaveData } from '../save'
import { createRng } from '../rng'
import type { ElixirId, GameState } from '../types'

// 造一个可开炼聚气丹的状态：境界达标、库存与灵石灵气齐备、炉位空
function brewable(seed = 1, recipe: ElixirId = 'juqi'): GameState {
  const s = createInitialState(seed)
  const def = ELIXIRS.find((e) => e.id === recipe)!
  s.realm = def.realm
  for (const [herb, n] of Object.entries(def.herbs)) s.inventory[herb as keyof GameState['inventory']] = n ?? 0
  s.resources.stones = def.stones
  s.resources.qi = def.qi
  return s
}

describe('炼丹坊：开炼校验序与扣除（DES-LINGZHIJI-ALCHEMY-001 §3.2）', () => {
  it('校验序：境界→炉位→材料→灵石→灵气，任一失败零消耗', () => {
    const s = createInitialState(1)
    // 境界锁用练气三层的凝神丹验证（聚气丹境界 0，初始状态天然满足）
    expect(canBrew(s, 'ningshen')).toBe('REALM_LOCKED')
    s.realm = 2
    s.alchemy.brewing = { recipe: 'ningshen', doneDay: 5 }
    expect(canBrew(s, 'ningshen')).toBe('ALREADY_DONE')
    s.alchemy = defaultAlchemy()
    expect(canBrew(s, 'ningshen')).toBe('NO_HERB') // 双材料全缺
    s.inventory.ninglu = 3
    expect(canBrew(s, 'ningshen')).toBe('NO_HERB') // 紫云芝仍缺
    s.inventory.ziyun = 1
    s.resources.stones = 0 // 初始 50 灵石足以支付，先清零验证灵石判断
    expect(canBrew(s, 'ningshen')).toBe('NO_STONES')
    s.resources.stones = 30
    s.resources.qi = 0
    expect(canBrew(s, 'ningshen')).toBe('NO_QI')
    s.resources.qi = 1
    expect(canBrew(s, 'ningshen')).toBeNull()
  })

  it('开炼成功：一次性扣材料/灵石/灵气，炉位记录丹方与成丹日', () => {
    const s = brewable()
    const r = applyAction(s, { type: 'ALCHEMY_BREW', recipe: 'juqi' })
    expect(r.ok).toBe(true)
    expect(s.inventory.qingling).toBe(0)
    expect(s.resources.stones).toBe(0)
    expect(s.resources.qi).toBe(0)
    expect(s.alchemy.brewing).toEqual({ recipe: 'juqi', doneDay: 1 + 3 })
    // 开炼动作日志入流（kind action，不弹 toast）
    expect(s.log[0].title).toBe('开炼 · 聚气丹')
  })

  it('炉位互斥：占用期间再开被拒且零消耗；两动作在月末定额相被全局门控拒绝', () => {
    const s = brewable()
    expect(applyAction(s, { type: 'ALCHEMY_BREW', recipe: 'juqi' }).ok).toBe(true)
    s.inventory.qingling = 5
    s.resources.stones = 10
    s.resources.qi = 1
    const before = { stones: s.resources.stones, qi: s.resources.qi }
    expect(applyAction(s, { type: 'ALCHEMY_BREW', recipe: 'juqi' })).toEqual({ ok: false, reason: 'ALREADY_DONE' })
    expect(s.resources.stones).toBe(before.stones)
    expect(s.resources.qi).toBe(before.qi)
    s.phase = 'quota'
    expect(applyAction(s, { type: 'ALCHEMY_COLLECT' }).reason).toBe('INVALID_TARGET')
  })
})

describe('炼丹坊：开炉前的材料和费用风险', () => {
  it('留出花材后按可缴当量计算，预览无扣除，实扣与预览一致', () => {
    const s = brewable()
    s.day = 360
    s.inventory.qingling = 15
    s.inventory.xiaoguang = s.inventory.shuangyue = 2
    s.resources.stones = 1200
    s.commissions.active = {
      id: 'fair-12-lantern', herb: 'xiaoguang', count: 2, extra: { herb: 'shuangyue', count: 2 },
      reward: { kind: 'dew', amount: 8, fair: 'lantern', month: 12 },
    }
    const before = structuredClone(s)
    const plan = brewPreview(s, 'juqi')!
    expect(plan).toMatchObject({ before: 15, after: 10, feeGap: 10, feeName: '「一河灯火」', used: '', confirm: true })
    expect(s).toEqual(before)
    expect(brew(s, 'juqi')).toBeNull()
    expect(quotaReserve(s).usable).toBe(plan.after)
    expect(s.resources.stones).toBe(plan.stones)
    expect(s.inventory).toMatchObject({ xiaoguang: 2, shuangyue: 2, qingling: 10 })
    expect(brewPreview(s, 'juqi')).toBeNull()
  })

  it('首月免罚，之后从足额变为不足或护仓期加深缺口才确认', () => {
    const s = brewable()
    s.inventory.qingling = 15
    s.day = 30
    expect(brewPreview(s, 'juqi')?.confirm).toBe(false)
    s.day = 31
    expect(brewPreview(s, 'juqi')?.confirm).toBe(true)
    s.inventory.qingling = 14
    s.day = 50
    expect(brewPreview(s, 'juqi')?.confirm).toBe(false)
    s.day++
    expect(brewPreview(s, 'juqi')?.confirm).toBe(true)
    s.inventory.qingling = 20
    expect(brewPreview(s, 'juqi')).toMatchObject({ after: 15, confirm: false })
  })

  it('只提示本炉动用的委托材料，不能开炉时不给预览', () => {
    const s = brewable()
    s.day = 31
    s.inventory.qingling = 8
    s.commissions.active = { id: 'one', herb: 'qingling', count: 5, reward: { kind: 'stones', amount: 40 } }
    expect(brewPreview(s, 'juqi')).toMatchObject({ used: '青灵草 2 株', confirm: true })
    s.inventory.qingling = 10
    expect(brewPreview(s, 'juqi')).toMatchObject({ used: '', confirm: false })
    s.resources.qi = 0
    expect(brewPreview(s, 'juqi')).toBeNull()
  })

  it('回信、初办、新主题和重办按各自费用计算，原已不足时只更新提示', () => {
    const s = brewable()
    s.day = 451
    s.inventory.qingling = 30
    function verify(price: number) {
      s.resources.stones = price + 10
      expect(brewPreview(s, 'juqi')).toMatchObject({ feeGap: 0, confirm: false })
      s.resources.stones--
      expect(brewPreview(s, 'juqi')).toMatchObject({ feeGap: 1, confirm: true })
      s.resources.stones -= 10
      expect(brewPreview(s, 'juqi')).toMatchObject({ feeGap: 11, confirm: false })
    }
    s.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
    s.commissions.active = letterOffer(s)
    verify(200)
    s.storyReplies = [...s.storyArts, ...s.storyArts]
    s.commissions.active = fairOffers(s).find(o => o.reward.kind === 'dew' && o.reward.fair === 'lantern')!
    verify(1200)
    s.storyFairs = ['dawn']
    verify(2200)
    s.storyFairs.push('lantern')
    verify(1600)
  })
})

describe('炼丹坊：成丹与领取', () => {
  it('未到 doneDay 返回 NOT_MATURE；到日领取：修为即服、炉位释放', () => {
    const s = brewable()
    applyAction(s, { type: 'ALCHEMY_BREW', recipe: 'juqi' })
    s.day = 3
    expect(applyAction(s, { type: 'ALCHEMY_COLLECT' }).reason).toBe('NOT_MATURE')
    s.day = 4
    const r = applyAction(s, { type: 'ALCHEMY_COLLECT' })
    expect(r.ok).toBe(true)
    expect(s.cultivation).toBe(10) // sim 校准定稿：聚气丹 修为+10（初版 15 使筑基提速 16% 超线）
    expect(s.alchemy.brewing).toBeNull()
    expect(s.log[0].title).toBe('丹成 · 聚气丹')
  })

  it('心得丹即服：凝神丹领取后心得入账；空炉领取拒绝', () => {
    const s = brewable(2, 'ningshen')
    expect(applyAction(s, { type: 'ALCHEMY_BREW', recipe: 'ningshen' }).ok).toBe(true)
    s.day += ELIXIRS.find((e) => e.id === 'ningshen')!.days
    expect(applyAction(s, { type: 'ALCHEMY_COLLECT' }).ok).toBe(true)
    expect(s.resources.insight).toBe(25)
    expect(applyAction(s, { type: 'ALCHEMY_COLLECT' }).reason).toBe('INVALID_TARGET')
  })

  it('入定批量推进 s.day 使 doneDay 相对提前：炼制中入定 3 天后聚气丹可直接领取', () => {
    const s = brewable()
    applyAction(s, { type: 'ALCHEMY_BREW', recipe: 'juqi' }) // doneDay = 4
    const info = runMeditationBatch(s, createRng(s.rngState), 3)
    expect(info).not.toBeNull()
    expect(s.day).toBe(4)
    expect(applyAction(s, { type: 'ALCHEMY_COLLECT' }).ok).toBe(true)
  })

  it('成丹后多日不领是合法挂起态（doneDay < day 不误杀）', () => {
    const s = brewable()
    applyAction(s, { type: 'ALCHEMY_BREW', recipe: 'juqi' })
    s.day = 12 // 成丹日 4，拖到 12 才领
    expect(validate(s)).toBeNull()
    expect(applyAction(s, { type: 'ALCHEMY_COLLECT' }).ok).toBe(true)
  })
})

describe('炼丹坊：天心丹筑基后长线定位（T67 校准，T66 走查③）', () => {
  it('练气九层（境界 8）满材料仍被境界锁：+320 单丹不再直达筑基', () => {
    const s = brewable(3, 'tianxin')
    s.realm = 8 // 练气九层修为 410~520 浮动、筑基线 520：旧门控下单颗 +320 三倍覆盖缺口 110 即通关
    expect(canBrew(s, 'tianxin')).toBe('REALM_LOCKED')
    s.realm = 9
    expect(canBrew(s, 'tianxin')).toBeNull()
  })

  it('中期起开炉缩短一天，突破不改已开炉的成丹日期', () => {
    const s = brewable(1, 'tianxin')
    s.cultivation = 899
    expect(realmProgress(s)).toMatchObject({ name: '筑基初期', next: 900, pct: 99 })
    expect(brew(s, 'tianxin')).toBeNull()
    gainCultivation(s, 1)
    expect(s.alchemy.brewing?.doneDay).toBe(s.day + 7)
    expect(realmProgress(s)).toMatchObject({ name: '筑基中期', next: 1800, pct: 0 })
    expect(brewDays(s, 'tianxin')).toBe(6)
    const next = brewable(2, 'tianxin')
    next.cultivation = 900
    expect(brew(next, 'tianxin')).toBeNull()
    expect(next.alchemy.brewing?.doneDay).toBe(next.day + 6)
    expect(next.log[0].text).toContain('6 天后')
    gainCultivation(s, 2300)
    expect(realmProgress(s)).toMatchObject({ name: '筑基圆满', next: undefined, pct: 100 })
    expect(s.log[0].text).toContain('相融')
    expect(s.log[0].text).toContain('灵气')
    expect(s.realm).toBe(9)
  })

  it('修为再高也要渡过天劫才有筑基加成', () => {
    const s = brewable()
    s.realm = 8
    gainCultivation(s, 4000)
    expect(s.tribulation.status).toBe('pending')
    expect(realmProgress(s).name).toBe('练气九层')
    expect(brewDays(s, 'juqi')).toBe(3)
  })

  it('筑基开炼领取：修为 +320 继续累计，境界保持筑基，炉位释放', () => {
    const s = brewable(3, 'tianxin')
    s.cultivation = 520 // 筑基档合理起点
    expect(applyAction(s, { type: 'ALCHEMY_BREW', recipe: 'tianxin' }).ok).toBe(true)
    expect(s.inventory.tianxin).toBe(0)
    expect(s.alchemy.brewing).toEqual({ recipe: 'tianxin', doneDay: 1 + 7 })
    s.day += ELIXIRS.find((e) => e.id === 'tianxin')!.days
    expect(applyAction(s, { type: 'ALCHEMY_COLLECT' }).ok).toBe(true)
    expect(s.cultivation).toBe(840) // 尚未达到筑基中期
    expect(s.realm).toBe(9)
    expect(s.alchemy.brewing).toBeNull()
  })
})

describe('炼丹坊：存档 v10（DES-LINGZHIJI-ALCHEMY-001 §3.4）', () => {
  it('v9 档迁移补空炉位且校验通过；doneDay 白名单与正整数校验', () => {
    const v9 = { version: 9, savedAt: 1, game: createInitialState(1) } as SaveData
    const migrated = applyMigrations(v9)
    expect(migrated.version).toBe(SAVE_VERSION)
    expect(migrated.game.alchemy).toEqual({ brewing: null })
    expect(validate(migrated.game)).toBeNull()

    const dirty = (mutate: (g: GameState) => void) => {
      const g = createInitialState(5)
      mutate(g)
      return validate(g)
    }
    expect(dirty((g) => { g.alchemy.brewing = { recipe: 'ghost' as ElixirId, doneDay: 4 } })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.alchemy.brewing = { recipe: 'juqi', doneDay: 0 } })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.alchemy.brewing = { recipe: 'juqi', doneDay: 4 } })).toBeNull()
  })

  it('丹方表 5 张且材料/天数/效果齐备', () => {
    expect(ELIXIRS).toHaveLength(5)
    for (const def of ELIXIRS) {
      expect(Object.keys(def.herbs).length).toBeGreaterThanOrEqual(1)
      expect(def.days).toBeGreaterThanOrEqual(3)
      expect(def.effect.amount).toBeGreaterThan(0)
    }
  })

  it('materialsText：丹方材料清单文案（弹层与日志共用）', () => {
    expect(materialsText(ELIXIRS[0])).toBe('青灵草×5')
    expect(materialsText(ELIXIRS[3])).toBe('碧髓竹×2、幽冥花×2、龙血藤×1')
  })
})
