// 经济（economy.md）：坊市买卖、应急领种、月末定额与欠缴；在 engine 克隆的 draft 上就地修改
import {
  CHARMS, HERB_BY_ID, HERBS, LETTER_COST, MARKET_EVENT_BY_ID, MONTH_DAYS, MUTATION_STORIES, STORY_COST, QUOTA_FAIL_CONTRIBUTION,
  QUOTA_FAIL_STONES, QUOTA_TARGET, REDEEM_COST, SCROLL_INSIGHT, SCROLL_PRICE,
  SEED_DISCOUNT_REALM, seasonOf, topRealmHerb, type CharmKind,
} from './constants'
import { addLog } from './log'
import { createRng, pick, type Rng } from './rng'
import type { GameState, Herb, HerbId, ReasonCode } from './types'

export const monthOf = (day: number) => Math.ceil(day / MONTH_DAYS)
export const dayInMonth = (day: number) => ((day - 1) % MONTH_DAYS) + 1

// 月末十天只保护被动损耗，玩家主动使用库存仍照常扣料。
export const quotaProtected = (day: number) => dayInMonth(day) > MONTH_DAYS - 10

// 首月免罚。其余月份从足额变为不足，或护仓期继续动用不足的储备，都应先提醒。
export function quotaAtRisk(day: number, before: number, after: number) {
  return monthOf(day) > 1 && after < QUOTA_TARGET && (before >= QUOTA_TARGET || quotaProtected(day))
}

// 定额折算：⌊售价 ÷ 4⌋ 向下取整（对弟子不利方向，防高阶灵草套利缴纳）
export const convertRate = (herb: Herb) => Math.floor(herb.sell / 4)

// 仓库、定额计划和炼丹用料都按表价折算，不随坊市行情波动。
export function quotaConverted(plan: Partial<Record<HerbId, number>>): number {
  return HERBS.reduce((sum, h) => sum + convertRate(h) * (plan[h.id] ?? 0), 0)
}

// 建议用量和花会期间随机取草都避开已备材料。玩家仍能自行分配全部库存。
export function availableStock(s: GameState, active = s.commissions.active) {
  const free = { ...s.inventory }
  if (active) {
    for (const item of [active, active.extra]) {
      if (item) free[item.herb] = Math.max(0, free[item.herb] - item.count)
    }
  }
  return free
}

// 清点与交易展示所有已备材料。被动护仓只额外保护花材，普通委托和来信仍按全仓判断。
export function quotaStock(s: GameState) {
  const total = quotaConverted(s.inventory)
  const free = availableStock(s)
  const freeValue = quotaConverted(free)
  const material = s.commissions.active?.reward.kind === 'dew' ? '花材' : '委托材料'
  const note = freeValue < total
    ? `留出已备${material}后，定额储备 ${freeValue}/${QUOTA_TARGET} 当量${freeValue < QUOTA_TARGET ? `，还差 ${QUOTA_TARGET - freeValue} 当量` : ''}。`
    : ''
  return { total, free, freeValue, material, note }
}

export function quotaReserve(s: GameState) {
  if (s.commissions.active?.reward.kind === 'dew') {
    const { total, freeValue, note } = quotaStock(s)
    return { total, usable: freeValue, note }
  }
  const total = quotaConverted(s.inventory)
  return { total, usable: total, note: '' }
}

// 选到预留材料时，只扣本次可自由使用的部分，避免重复扣掉同一株。
export function quotaAfterUse(free: GameState['inventory'], plan: Partial<Record<HerbId, number>>) {
  return HERBS.reduce((sum, h) => sum + Math.max(0, free[h.id] - (plan[h.id] ?? 0)) * convertRate(h), 0)
}

// 只报这次操作会挪用的株数，委托原本就短缺的部分不重复计算。
export function commissionUse(s: GameState, plan: Partial<Record<HerbId, number>>) {
  if (!s.commissions.active) return ''
  const free = availableStock(s)
  return HERBS.filter(h => (plan[h.id] ?? 0) > free[h.id])
    .map(h => `${h.name} ${plan[h.id]! - free[h.id]} 株`).join('、')
}

export function saleSurplus(free: GameState['inventory'], id: HerbId) {
  const spare = quotaConverted(free) - QUOTA_TARGET
  return Math.max(0, Math.min(free[id], Math.floor(spare / convertRate(HERB_BY_ID[id]))))
}

// 种子价：练气六层起 9 折，单价向上取整（残卷不受影响）
export function seedPrice(s: GameState, herb: HerbId): number {
  const def = HERB_BY_ID[herb]
  return s.realm >= SEED_DISCOUNT_REALM ? Math.ceil(def.price * 0.9) : def.price
}

export function buySeed(s: GameState, herb: HerbId): ReasonCode | null {
  if (HERB_BY_ID[herb].hybrid) return 'INVALID_TARGET'
  const price = seedPrice(s, herb)
  if (s.resources.stones < price) return 'NO_STONES'
  s.resources.stones -= price
  s.seeds[herb] += 1
  addLog(s, { kind: 'action', icon: '🛍️', title: `购买 ${HERB_BY_ID[herb].name}种`, text: `−${price} 灵石` })
  return null
}

export function scrollUnneeded(s: GameState) {
  if (s.commissions.active?.reward.kind === 'qi') return s.resources.insight >= LETTER_COST.insight
  return s.gongfa >= 5 && s.resources.insight >= (MUTATION_STORIES.length - s.storyArts.length) * STORY_COST.insight
}

export function buyScroll(s: GameState): ReasonCode | null {
  if (scrollUnneeded(s)) return 'NOT_ELIGIBLE'
  if (s.resources.stones < SCROLL_PRICE) return 'NO_STONES'
  s.resources.stones -= SCROLL_PRICE
  s.resources.insight += SCROLL_INSIGHT
  addLog(s, { kind: 'action', icon: '📜', title: '购买功法残卷', text: `心得 +${SCROLL_INSIGHT}（−${SCROLL_PRICE} 灵石）` })
  return null
}

// 日终才把聚灵符转为生效中的翻倍，避免和当天灵泉混用同一个开关。
export function charmUsed(s: GameState, kind: CharmKind): boolean {
  return kind === 'infusion' ? !!s.pendingTomorrow.infusionCharm : s.wateredToday
}

export function buyCharm(s: GameState, kind: CharmKind): ReasonCode | null {
  if (charmUsed(s, kind)) return 'NOT_ELIGIBLE'
  const charm = CHARMS[kind]
  if (s.resources.stones < charm.price) return 'NO_STONES'
  s.resources.stones -= charm.price
  if (kind === 'infusion') {
    s.pendingTomorrow.infusionCharm = true
    addLog(s, { kind: 'action', icon: '🧧', title: '使用聚灵符', text: `−${charm.price} 灵石，明日灌注效果翻倍` })
  } else {
    for (const f of s.fields) if (f.status === 'growing') f.dry = 0
    s.wateredToday = true
    addLog(s, { kind: 'action', icon: '🧧', title: '使用润土符', text: `−${charm.price} 灵石，全田缺水清零，今日视同已浇灌` })
  }
  return null
}

// 行情系数（market-events.md §3.3，T57）：当月市场事件命中该草返回其系数，否则 1。
// target 动态解析（seasonal/topRealm 结算期算），存档只存事件 id——跨境界/扩容存档安全
export function eventMultOf(s: GameState, herb: HerbId): number {
  const ev = s.market.current ? MARKET_EVENT_BY_ID[s.market.current] : null
  if (!ev) return 1
  if (ev.target === '*') return ev.mult
  if (Array.isArray(ev.target)) return ev.target.includes(herb) ? ev.mult : 1
  if (ev.target === 'seasonal') {
    const def = HERB_BY_ID[herb]
    return def.allSeason || def.seasons.includes(seasonOf(monthOf(s.day))) ? ev.mult : 1
  }
  return herb === topRealmHerb(s.realm).id ? ev.mult : 1
}

// 出售：单价 = 表价 × 当月行情系数，向下取整且最低 1（economy.md §3.2）
export function sellPrice(s: GameState, herb: HerbId): number {
  return Math.max(1, Math.floor(HERB_BY_ID[herb].sell * eventMultOf(s, herb)))
}

export function sellHerb(s: GameState, herb: HerbId, count: number): ReasonCode | null {
  if (!Number.isInteger(count) || count < 1 || s.inventory[herb] < count) return 'NO_HERB'
  const unit = sellPrice(s, herb)
  s.inventory[herb] -= count
  s.resources.stones += unit * count
  addLog(s, { kind: 'action', icon: '💰', title: `出售 ${HERB_BY_ID[herb].name} ×${count}`, text: `+${unit * count} 灵石（单价 ${unit}）` })
  return null
}

// 应急领种（economy.md §3.2）：谓词全部成立才可领，领取后条件自然失效
export function emergencyEligible(s: GameState): boolean {
  const hasUsable = HERBS.some((h) => s.realm >= h.realm && s.seeds[h.id] > 0)
  const cheapest = Math.min(...HERBS.filter((h) => !h.hybrid && s.realm >= h.realm).map((h) => h.price))
  return (
    // 被收回的田没有作物，不应阻止玩家在剩余空田恢复经营。
    s.fields.some((f) => f.status === 'empty') &&
    s.fields.every((f) => f.status === 'empty' || f.status === 'confiscated') &&
    HERBS.every((h) => s.inventory[h.id] === 0) &&
    !hasUsable &&
    s.resources.stones < cheapest
  )
}

export function emergencySeed(s: GameState): ReasonCode | null {
  if (!emergencyEligible(s)) return 'NOT_ELIGIBLE'
  s.seeds.qingling += 1
  addLog(s, { kind: 'settle', icon: '🎁', title: '应急领种', text: '执事发下 1 枚青灵草种子，莫要荒废灵田' })
  return null
}

// 清点时用当前随机数的副本预告田号，真正结算才推进随机序列。
export function quotaPenalty(s: GameState, rng: Rng = createRng(s.rngState)) {
  const exempt = monthOf(s.day) === 1
  const contribution = exempt ? 0 : Math.min(s.resources.contribution, QUOTA_FAIL_CONTRIBUTION)
  const stones = exempt ? 0 : Math.min(s.resources.stones, QUOTA_FAIL_STONES)
  const debit = [
    contribution && `贡献 −${contribution}`,
    stones && `灵石 −${stones}`,
  ].filter(Boolean).join('、') || (exempt ? '首月适应期免罚' : '贡献和灵石均为 0，本次不扣')
  const repeated = !exempt && s.month.unpaidStreak >= 1
  const candidates = repeated ? s.fields.filter(f => f.status !== 'confiscated') : []
  const field = candidates.length > 1 ? candidates.find(f => f.status === 'empty') ?? pick(rng, candidates) : undefined
  const refund = field?.herb && field.status !== 'empty' ? field.herb : undefined
  const land = field
    ? `收回 ${field.id} 号${refund ? `田，退还${HERB_BY_ID[refund].name}种子 1 粒，当茬收成不保留` : '空田'}`
    : repeated ? '仅剩一块灵田，免收回' : ''
  return { contribution, stones, debit, repeated, field, refund, land }
}

function confiscateField(s: GameState, penalty: ReturnType<typeof quotaPenalty>) {
  const { field: target, refund, land } = penalty
  if (!target) return
  if (refund) s.seeds[refund] += 1
  // 地力与茬口随田保留（farming-depth.md §5），赎回后延续
  s.fields[s.fields.indexOf(target)] = {
    id: target.id,
    status: 'confiscated',
    fertility: target.fertility,
    lastCrop: target.lastCrop,
    refundSeed: refund,
  }
  addLog(s, { kind: 'settle', icon: '🔒', title: '灵田被收回', text: `${land}，可花 ${REDEEM_COST} 贡献赎回` })
}

// 先最少超额，再最少占用委托，最后保留行情好的草。每个可达当量只需保留最优方案。
export function autofillQuotaPlan(s: GameState, target: number = QUOTA_TARGET): Partial<Record<HerbId, number>> {
  type Plan = { herbs: Partial<Record<HerbId, number>>; reserved: number; value: number }
  const plans: Plan[] = [{ herbs: {}, reserved: 0, value: 0 }]
  const free = availableStock(s)
  let over = Infinity
  let below = 0
  for (const herb of [...HERBS].sort((a, b) => convertRate(a) - convertRate(b))) {
    const rate = convertRate(herb)
    const stock = Math.min(s.inventory[herb.id], Math.ceil(target / rate))
    const price = sellPrice(s, herb.id)
    for (let n = 0; n < stock; n++) {
      // 每种草先取不影响委托的部分。倒序遍历，避免同一株在本轮重复使用。
      for (let value = target - 1; value >= 0; value--) {
        const plan = plans[value]
        if (!plan) continue
        const next = value + rate
        const prev = plans[next]
        const reserved = plan.reserved + (n < free[herb.id] ? 0 : 1)
        const cost = plan.value + price
        if (prev && (reserved > prev.reserved || (reserved === prev.reserved && cost >= prev.value))) continue
        const herbs = { ...plan.herbs, [herb.id]: (plan.herbs[herb.id] ?? 0) + 1 }
        plans[next] = { herbs, reserved, value: cost }
        if (next >= target) over = Math.min(over, next)
        else below = Math.max(below, next)
      }
    }
  }
  return (plans[over] ?? plans[below]).herbs
}

// 保留原来的最小超额方案。只有它会占用材料且余粮够缴时，才需要第二份预填。
// 余粮已经扣过预留，试算时不再计入活跃委托。
export function quotaPrefills(s: GameState) {
  const standard = autofillQuotaPlan(s)
  const reserved = commissionUse(s, standard)
  const stock = quotaStock(s)
  const keep = reserved && stock.freeValue >= QUOTA_TARGET
    ? autofillQuotaPlan({ ...s, inventory: stock.free, commissions: { ...s.commissions, active: null } })
    : null
  return { standard, reserved, keep, ...stock }
}

// 月末定额结算（economy.md §3.3）：pay=true 时按 plan 缴纳（需足额），否则按欠缴规则处罚
export function resolveQuota(
  s: GameState,
  pay: boolean,
  plan: Partial<Record<HerbId, number>>,
  rng: Rng,
): ReasonCode | null {
  const month = monthOf(s.day)
  if (pay) {
    let converted = 0
    const parts: string[] = []
    for (const [id, n] of Object.entries(plan)) {
      const herb = id as HerbId
      const count = n ?? 0
      if (!Object.hasOwn(HERB_BY_ID, herb) || !Number.isInteger(count) || count < 0 || s.inventory[herb] < count) return 'NOT_ELIGIBLE'
      converted += convertRate(HERB_BY_ID[herb]) * count
    }
    // 先核对总额，避免可变调用在缴纳不足时扣除库存。
    if (converted < QUOTA_TARGET) return 'NOT_ENOUGH_QUOTA'
    for (const [id, n] of Object.entries(plan)) {
      const herb = id as HerbId
      const count = n ?? 0
      if (count <= 0) continue
      parts.push(`${HERB_BY_ID[herb].name}×${count}`)
      s.inventory[herb] -= count
    }
    s.resources.contribution += 10
    s.month.unpaidStreak = 0
    s.month.ledger.push({ month, paid: true, detail: `足额缴纳（${parts.join('、')}，折算 ${converted} 当量）` })
    addLog(s, { kind: 'settle', icon: '🧾', title: `第 ${month} 月定额缴纳`, text: `折算 ${converted} 当量，贡献 +10` })
  } else if (month === 1) {
    // 首月适应期：不罚、不计欠缴；按期缴纳才有贡献（此处为放弃）
    s.month.ledger.push({ month, paid: false, detail: '欠缴（首月适应期免罚）' })
    addLog(s, { kind: 'settle', icon: '🧾', title: `第 ${month} 月欠缴`, text: '首月适应期，不予追究' })
  } else {
    const penalty = quotaPenalty(s, rng)
    s.resources.contribution -= penalty.contribution
    s.resources.stones -= penalty.stones
    s.month.unpaidStreak = penalty.repeated ? 0 : 1
    const detail = [penalty.debit, penalty.land].filter(Boolean).join('，')
    s.month.ledger.push({ month, paid: false, detail: `欠缴（${detail}）` })
    addLog(s, { kind: 'settle', icon: '⚠️', title: `第 ${month} 月欠缴`, text: penalty.debit })
    confiscateField(s, penalty)
  }
  return null
}
