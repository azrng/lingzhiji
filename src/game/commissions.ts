// 灵植堂委托（cultivation-commissions.md，M6b）：引擎侧实现（存档 v6 起接真实 GameState）。
// 月初在 advanceDay 生成选项（境界可播种池 + 确定性 rng，结果入档刷新不重抽）；
// 接取/交付/放弃为 0 AP 引擎动作。定额储备不在快照单列：视图用 convertRate 对 inventory 求合计（与大殿定额面板 QuotaPanel 同口径）。
import { COMMISSION_OFFERS, COMMISSION_QUOTA_EQUIV, COMMISSION_SEED_REWARD, HERB_BY_ID, HERBS, HYBRIDS, LETTER_COST, MONTH_DAYS, QUOTA_TARGET, seasonOf } from './constants'
import { availableStock, convertRate, dayInMonth, monthOf, quotaConverted, saleSurplus, seedPrice, sellPrice } from './economy'
import { FAIR_IDS, fairDetails, fairOffers, letterDetails, letterOffer, REPLY_TOTAL } from './storyLetters'
import { daysToMaturity, fieldEstimate, gainQi, harvestStatus, hybridForField, hybridPartner, neighborFields, plantEstimate, plantingQi } from './farming'
import { addLog } from './log'
import type { Rng } from './rng'
import type { CommissionOffer, CommissionReward, CommissionsState, Field, GameState, HerbId, ReasonCode } from './types'

export type { CommissionOffer, CommissionReward }

// 空委托状态：新档开局与 v5→v6 迁移共用；首月不出委托（需求 §4.1「从第 2 月起」），选项由后续月初生成
export function defaultCommissions(): CommissionsState {
  return { offers: [], acceptedThisMonth: false, active: null }
}

// 奖励定价（L2 持平档，commission-sim.ts rewardAmount 同款）：value = 交付草的坊市市值；
// 灵石/心得按 1:1、贡献折半（贡献日收入约为灵石一半的稀缺度）、种子固定枚数；类型由生成时 rng 抽取。
// T58 防哑弹：当前灵气连 1 株该草都种不下时排除 seed 档（种子对无灵气玩家即时价值为零，换即时资源）；
// 月中灵气恢复后生成的委托不受影响
function rewardOf(s: GameState, herb: HerbId, count: number, rng: Rng, prior: CommissionOffer[], extra?: { herb: HerbId; count: number }): CommissionReward {
  const value = HERB_BY_ID[herb].sell * count + (extra ? HERB_BY_ID[extra.herb].sell * extra.count : 0)
  // 每月仅有两份，灵石与贡献始终可选。避开同种奖励，满级后不再派发心得。
  const kinds = (['stones', 'contribution', 'insight', 'seed'] as const).filter(k => {
    if (prior.some(o => o.reward.kind === k)) return false
    if (k === 'insight') return s.gongfa < 5
    if (k === 'seed') return !HERB_BY_ID[herb].hybrid && s.resources.qi >= HERB_BY_ID[herb].qi
    return true
  })
  const kind = kinds[Math.floor(rng.next() * kinds.length)]
  switch (kind) {
    case 'stones':
      return { kind: 'stones', amount: Math.ceil(value) }
    case 'contribution':
      return { kind: 'contribution', amount: Math.ceil(value / 2) }
    case 'insight':
      return { kind: 'insight', amount: Math.ceil(value) }
    case 'seed':
      return { kind: 'seed', herb, amount: COMMISSION_SEED_REWARD }
  }
}

// 月初第一份从普通草全池抽取，第二份优先相融配方与已持有的杂交草，其次当令草。
// 数量 ≈COMMISSION_QUOTA_EQUIV 当量（±1 株，下限 2）；id 由「月 + 灵草」构成，每月互异天然唯一
export function rollOffers(s: GameState, month: number, rng: Rng): CommissionOffer[] {
  const realmPool = HERBS.filter((h) => !h.hybrid && s.realm >= h.realm)
  const seasonal = realmPool.filter((h) => h.allSeason || h.seasons.includes(seasonOf(month)))
  const offers: CommissionOffer[] = []
  const taken = new Set<HerbId>()
  for (let i = 0; i < COMMISSION_OFFERS; i++) {
    if (i === 1) {
      // 第二份优先提供能种植的父本组合；筑基后可出现已拥有的杂交草。
      const pairs = HYBRIDS.filter((recipe) => recipe.parents.every((id) => HERB_BY_ID[id].realm <= s.realm))
      const hybrids = HYBRIDS.filter((recipe) => s.realm >= 9 && s.codex[recipe.id].unlocked && (s.seeds[recipe.id] > 0 || s.inventory[recipe.id] > 0))
      // 不挤占第一份所需的库存，有未发现配方时优先给出线索。仅有一组可种时保留它。
      const distinct = pairs.filter(r => r.parents.every(id => !taken.has(id)))
      const available = distinct.length ? distinct : pairs
      const unknown = available.filter(r => !s.codex[r.id].unlocked)
      const recipes = unknown.length ? unknown : available
      const options = [...recipes.map((recipe) => ({ kind: 'pair' as const, recipe })), ...hybrids.map((recipe) => ({ kind: 'hybrid' as const, recipe }))]
      if (options.length) {
        const selected = options[Math.floor(rng.next() * options.length)]
        const herb = selected.kind === 'pair' ? selected.recipe.parents[0] : selected.recipe.id
        const count = Math.max(1, Math.ceil(COMMISSION_QUOTA_EQUIV / (selected.kind === 'pair' ? 2 : 1) / convertRate(HERB_BY_ID[herb])))
        const extra = selected.kind === 'pair' ? { herb: selected.recipe.parents[1], count: Math.max(1, Math.ceil(COMMISSION_QUOTA_EQUIV / 2 / convertRate(HERB_BY_ID[selected.recipe.parents[1]]))) } : undefined
        offers.push({ id: `m${month}-${herb}-${selected.recipe.id}`, herb, count, ...(extra ? { extra } : {}), reward: rewardOf(s, herb, count, rng, offers, extra) })
        continue
      }
    }
    const preferred = i === 1 ? seasonal : realmPool
    const pool = preferred.filter((h) => !taken.has(h.id))
    const final = pool.length ? pool : realmPool.filter((h) => !taken.has(h.id)) // 当令池被占走时回落全池
    if (!final.length) break
    const herb = final[Math.floor(rng.next() * final.length)]
    taken.add(herb.id)
    const count = Math.max(2, Math.ceil(COMMISSION_QUOTA_EQUIV / convertRate(herb)) + (rng.next() < 0.5 ? 0 : 1))
    offers.push({ id: `m${month}-${herb.id}`, herb: herb.id, count, reward: rewardOf(s, herb.id, count, rng, offers) })
  }
  return offers
}

// 月初刷新（挂在 advanceDay，cultivation-commissions.md §3.1）：未接取选项换新、接取资格重置；活跃委托跨月保留
export function refreshOnMonthStart(s: GameState, rng: Rng): void {
  s.commissions.offers = rollOffers(s, monthOf(s.day), rng)
  s.commissions.acceptedThisMonth = false
}

// 接取：本月资格未用且无活跃委托才允许；选项 id 必须命中本月清单（跨月旧 id / 伪造 id 拒绝）
export function accept(s: GameState, offerId: string): ReasonCode | null {
  if (s.commissions.acceptedThisMonth || s.commissions.active) return 'NOT_ELIGIBLE'
  const offer = snapshot(s).offers.find((o) => o.id === offerId)
  if (!offer) return 'INVALID_TARGET'
  s.commissions.active = offer
  s.commissions.acceptedThisMonth = true
  const letter = letterDetails(s, offer)
  const fair = fairDetails(s, offer)
  const title = fair ? `筹办 · ${fair.title}` : letter ? `接信 · ${letter.title}` : '接下灵植堂委托'
  const cost = fair ? `举办时付 ${fair.price} 灵石` : letter ? `送达时另付 ${letter.cost}` : ''
  addLog(s, { kind: 'action', icon: '📜', title,
    text: cost ? `${offerText(offer)}，${cost}，可跨月备料。` : `${offerText(offer)} · 完成后 ${offerRewardText(s, offer)}` })
  return null
}

// 交付：先完整校验库存再一次性扣草发奖（只结算一次）；库存不足返回 NO_HERB 且不产生任何副作用
export function deliver(s: GameState): ReasonCode | null {
  const offer = s.commissions.active
  if (!offer) return 'NOT_ELIGIBLE'
  if (s.inventory[offer.herb] < offer.count || (offer.extra && s.inventory[offer.extra.herb] < offer.extra.count)) return 'NO_HERB'
  const letter = letterDetails(s, offer)
  const fair = fairDetails(s, offer)
  if ((fair && fair.balance < 0) || (letter && s.resources.stones < LETTER_COST.stones)) return 'NO_STONES'
  if (letter && s.resources.insight < LETTER_COST.insight) return 'NO_INSIGHT'
  // 灵气余量、空田和回信进度都会在交付时改变，成功提示按变动前的快照记录。
  const reward = offerRewardText(s, offer)
  s.inventory[offer.herb] -= offer.count
  if (offer.extra) s.inventory[offer.extra.herb] -= offer.extra.count
  if (fair) {
    s.resources.stones -= fair.price
    s.letterDew += fair.dew
    if (!fair.repeat) s.storyFairs.push(fair.fair)
  } else if (offer.reward.kind === 'qi' && letter) {
    s.resources.stones -= LETTER_COST.stones
    s.resources.insight -= LETTER_COST.insight
    gainQi(s, letter.qi)
    s.letterDew += letter.dew
    for (const f of letter.fields) f.fertility = f.fertility === 0 ? 1 : 2
    if (letter.reply) s.storyReplies.push(offer.reward.art)
  } else if (offer.reward.kind === 'seed') s.seeds[offer.reward.herb] += offer.reward.amount
  else if (offer.reward.kind !== 'dew' && offer.reward.kind !== 'qi') s.resources[offer.reward.kind] += offer.reward.amount
  for (const id of craneSeeds(s, offer)) s.seeds[id] += 1
  s.commissions.active = null
  const title = fair ? `花会 · ${fair.title}` : letter ? `送达 · ${letter.title}` : '委托交付完成'
  const fee = fair ? `${fair.price} 灵石` : letter?.cost
  addLog(s, { kind: 'action', icon: '🎁', title,
    text: `${offerText(offer)}${fee ? `，另付 ${fee}` : ''} · ${reward}` })
  if (fair) addLog(s, { kind: 'event', icon: '📜',
    title: fair.repeat ? `重逢 · ${fair.title}` : `花会小记 · ${s.storyFairs.length}/${FAIR_IDS.length}`, text: fair.story })
  if (letter?.reply) addLog(s, { kind: 'event', icon: '📜',
    title: `${letter.sender}回信 · ${s.storyReplies.length}/${REPLY_TOTAL}`, text: letter.reply })
  return null
}

// 放弃：无惩罚不扣库存；本月资格保持已用（口径②），下月自然刷新
export function abandon(s: GameState): ReasonCode | null {
  const offer = s.commissions.active
  if (!offer) return 'NOT_ELIGIBLE'
  s.commissions.active = null
  s.commissions.acceptedThisMonth = true
  addLog(s, { kind: 'action', icon: '🍂', title: '放弃委托', text: `${offerText(offer)}委托已放弃，本月不可再接` })
  return null
}

// 与旧单草委托共用展示和扣减口径。
export function offerItems(offer: CommissionOffer): { herb: HerbId; count: number }[] {
  return [{ herb: offer.herb, count: offer.count }, ...(offer.extra ? [offer.extra] : [])]
}

type PartnerOption = {
  field: number
  id: HerbId
  partner: number
  cost: number
  qiGap: number
  stoneGap: number
}

function comparePartners(a: PartnerOption, b: PartnerOption) {
  const blocked = (p: PartnerOption) => Number(p.qiGap > 0 || p.stoneGap > 0)
  return blocked(a) - blocked(b) || a.cost - b.cost || a.qiGap - b.qiGap
}

function partnerHint(p: PartnerOption, alternative: boolean) {
  const seed = p.stoneGap ? `买种还差 ${p.stoneGap} 灵石` : p.cost ? `买种需 ${p.cost} 灵石` : '已有种子'
  const qi = p.qiGap ? `，还缺 ${p.qiGap} 灵气` : ''
  const plant = alternative
    ? `备选 · ${p.field} 号田也可改种${HERB_BY_ID[p.id].name}，与 ${p.partner} 号田相融`
    : `留住 ${p.partner} 号田，在 ${p.field} 号田补种${HERB_BY_ID[p.id].name}`
  return `${plant}（${seed}${qi}）`
}

// 缺杂交种时先看已有配对，再找只差一株的空田。只把确实能派上用场的父本排到播种列表前面。
function seedPlan(s: GameState, herb: HerbId, parents: [HerbId, HerbId]) {
  const pairs = []
  for (const field of s.fields) {
    const match = hybridForField(s.fields, field.id)
    if (match?.id !== herb) continue
    const neighbor = s.fields.find(f => f.id === match.partnerId)!
    const days = Math.max(daysToMaturity(s, field), daysToMaturity(s, neighbor))
    const plots = [field.id, neighbor.id].sort((a, b) => a - b)
    pairs.push({ plots, days })
  }
  const pair = pairs.sort((a, b) => a.days - b.days)[0]
  if (pair) {
    const where = pair.plots.join('、') + ' 号田'
    const hint = pair.days ? `等 ${where}都成熟，约 ${pair.days} 天后收一株取种`
      : `${where}都已成熟，${s.ap ? '' : '行动力恢复后'}收一株取种`
    return { kind: 'paired' as const, hint, days: pair.days }
  }

  const empty = s.fields.filter(f => f.status === 'empty')
  const options: PartnerOption[] = []
  for (const field of empty) {
    for (const id of parents) {
      const match = hybridPartner(s.fields, field.id, id)
      if (match?.id !== herb) continue
      const cost = s.seeds[id] ? 0 : seedPrice(s, id)
      const qiGap = Math.max(0, plantingQi(s, id) - s.resources.qi)
      const stoneGap = Math.max(0, cost - s.resources.stones)
      options.push({ field: field.id, id, partner: match.partnerId, cost, qiGap, stoneGap })
    }
  }
  if (options.length) {
    const best = options.sort(comparePartners)[0]
    return { kind: 'complete' as const, options, best, alternative: false }
  }

  const plots = empty.filter(f => neighborFields(empty, f.id).length).map(f => f.id)
  const names = parents.map(id => HERB_BY_ID[id].name).join('与')
  const hint = plots.length ? `取种 · ${names}相邻同熟` : `取种需${names}相邻同熟，暂缺相邻空田`
  return { kind: 'start' as const, hint, plots, names }
}

// 筹备时区分库存、在田和种子。田中产量受缺水等影响，收获前不抵扣缺口。
export function herbGap(s: GameState, herb: HerbId, count: number) {
  const missing = Math.max(0, count - s.inventory[herb])
  const fields = s.fields.filter(f => f.herb === herb && (f.status === 'growing' || f.status === 'mature'))
  const expected = fields.reduce((sum, f) => sum + fieldEstimate(f, s.gongfa), 0)
  const ready = fields.filter(f => f.status === 'mature').map(f => f.id)
  const days = fields.length ? Math.min(...fields.map(f => daysToMaturity(s, f))) : 0
  const seeds = s.seeds[herb]
  const parents = missing > expected && !seeds && s.codex[herb].unlocked
    ? HYBRIDS.find(recipe => recipe.id === herb)?.parents : undefined
  return { herb, missing, expected, ready, days, seeds, parents }
}

// 选主题与接取后共用备料信息。默认仍查看已接委托，预览不占用本月名额。
export function commissionGaps(s: GameState, offer = s.commissions.active) {
  if (!offer) return []
  const gaps = offerItems(offer).map(({ herb, count }) => herbGap(s, herb, count))
    .filter(gap => gap.missing > 0)
    .map(gap => ({ ...gap, source: gap.parents && seedPlan(s, gap.herb, gap.parents) }))

  // 花会最多两种花。若都需要同一块空田，先尝试错开田号，只有一处可种时明确标出备选。
  const plans = gaps.flatMap(({ source }) => source?.kind === 'complete' ? [source] : [])
    .sort((a, b) => comparePartners(a.best, b.best))
  const [first, second] = plans
  if (second && first.best.field === second.best.field) {
    const other = second.options.find(o => o.field !== first.best.field)
    const swap = first.options.find(o => o.field !== second.best.field)
    if (other) second.best = other
    else if (swap) first.best = swap
    else second.alternative = true
  }

  // 再信可能同时需要杂交草和父本。建议留到补种后再收的田，仍允许手动收获。
  return gaps.map(gap => {
    const { source, ready } = gap
    const held = ready.filter(id => plans.some(p => p.best.partner === id))
    const hint = source?.kind === 'complete' ? partnerHint(source.best, source.alternative) : source?.hint
    return { ...gap, held, hint }
  })
}

export function plannedPartners(gaps: ReturnType<typeof commissionGaps>) {
  return gaps.flatMap(({ source }) => source?.kind === 'complete' ? [source.best] : [])
}

// 加速前后与田间共用同一份收获建议。缺一株即可相融的成熟田仍允许手收，单独列为建议保留。
export function harvestAdvice(s: GameState, gaps = commissionGaps(s)) {
  const status = harvestStatus(s.fields)
  const partners = plannedPartners(gaps)
  const kept = status.ready.filter(id => partners.some(p => p.partner === id))
  const collect = status.ready.filter(id => !kept.includes(id))
  return { ...status, partners, kept, collect }
}

// 花材已有着落且暂无余粮时才考虑用空田筹款，不动杂交种。只按本次实际需要支出的种价估算。
export function fairCropPlan(s: GameState, plot?: Field) {
  const active = s.commissions.active
  const fair = active && fairDetails(s, active)
  if (!fair || fair.balance >= 0 || fair.sale) return null
  const gaps = commissionGaps(s)
  if (gaps.some(gap => gap.expected < gap.missing)) return null
  const need = -fair.balance
  const free = availableStock(s)
  const untilQuota = MONTH_DAYS - dayInMonth(s.day)
  const sellable = (herb: HerbId, amount: number, days: number) => {
    // 加速到第 30 天会先结算。当前没有任何可售余量，缴足本月就会用尽现货，下月须重新留足定额。
    if (days > 0 && days >= untilQuota) {
      if (quotaConverted(free) < QUOTA_TARGET) return 0
      return Math.max(0, amount - Math.ceil(QUOTA_TARGET / convertRate(HERB_BY_ID[herb])))
    }
    return Math.min(amount, saleSurplus({ ...free, [herb]: free[herb] + amount }, herb))
  }
  // 已有一块田的余量够补齐时，先等它收成。杂交花要先补足委托才能出售。
  for (const f of s.fields) {
    if (!f.herb || (f.status !== 'growing' && f.status !== 'mature')) continue
    const herb = f.herb
    const days = daysToMaturity(s, f)
    const missing = gaps.find(gap => gap.herb === herb)?.missing ?? 0
    const quantity = Math.max(0, fieldEstimate(f, s.gongfa) - missing)
    const count = Math.ceil(need / sellPrice(s, herb))
    if (sellable(herb, quantity, days) >= count) {
      return { kind: 'harvest' as const, fieldId: f.id, herb, count, ready: f.status === 'mature' }
    }
  }

  const plans = []
  for (const field of plot ? [plot] : s.fields) {
    if (field.status !== 'empty') continue
    for (const herb of HERBS) {
      if (herb.hybrid || herb.realm > s.realm || plantingQi(s, herb.id) > s.resources.qi) continue
      const cost = s.seeds[herb.id] ? 0 : seedPrice(s, herb.id)
      if (cost > s.resources.stones) continue
      const { days, yieldCount, price } = plantEstimate(s, field, herb.id)
      const count = Math.min(sellable(herb.id, yieldCount, days), Math.ceil((need + cost) / price))
      const gain = count * price - cost
      if (gain <= 0) continue
      // 只比较能填上本场缺口的金额，避免为几块灵石推荐昂贵的长周期作物。
      const rate = Math.min(need, gain) / days
      plans.push({ kind: 'plant' as const, fieldId: field.id, herb: herb.id, days, cost, count, gain, rate })
    }
  }
  // 每个生长日可筹得的灵石相同时，优先少花钱、早收获。
  return plans.sort((a, b) => b.rate - a.rate || a.cost - b.cost || a.days - b.days).at(0) ?? null
}

export function fairCropHint(s: GameState) {
  const plan = fairCropPlan(s)
  if (!plan) return ''
  if (plan.kind === 'harvest') {
    const when = plan.ready ? '已成熟' : '成熟后'
    return `${plan.fieldId} 号田的${HERB_BY_ID[plan.herb].name}${when}，留出花材和定额，按现价预计卖 ${plan.count} 株就够了。`
  }
  const seed = plan.cost ? `买种需 ${plan.cost} 灵石` : '已有种子'
  return `可在 ${plan.fieldId} 号田种${HERB_BY_ID[plan.herb].name}，${seed}，约 ${plan.days} 天成熟。按现价留足定额后预计可筹 ${plan.gain} 灵石。`
}

// 先利用已种的花或相邻父本，避免玩家为同一份材料再种一轮。
export function fairGapHint(s: GameState, gap: ReturnType<typeof commissionGaps>[number]) {
  const { expected, missing, ready, days, seeds, hint, held } = gap
  const steps: string[] = []
  if (expected) {
    // 先熟的普通草也可能正等邻株相融，不能同时催收和催等。
    const safe = harvestStatus(s.fields).ready.filter(id => ready.includes(id) && !held.includes(id))
    let when = `首批还需 ${days} 天`
    if (safe.length) when = `${safe.join('、')} 号田${s.ap ? '可收' : '已熟，行动力恢复后可收'}`
    else if (held.length) when = `${held.join('、')} 号田已熟，可留作相融`
    else if (ready.length) when = `${ready.join('、')} 号田已熟，等邻株成熟再收可相融`
    steps.push(`田中预计 ${expected} 株，${when}`)
  }
  if (expected < missing && seeds) steps.push(`有种子 ${seeds} 粒待播`)
  if (hint) steps.push(hint)
  return steps.join('。')
}

// 接取前后共用相同的仓库快照。缺料时不展示无法执行的负数余额。
export function offerPreview(s: GameState, offer: CommissionOffer) {
  const items = offerItems(offer)
  const missing = items.filter(i => s.inventory[i.herb] < i.count)
    .map(i => `${HERB_BY_ID[i.herb].name} ${i.count - s.inventory[i.herb]} 株`).join('、')
  const value = items.reduce((sum, i) => sum + sellPrice(s, i.herb) * i.count, 0)
  const cost = items.reduce((sum, i) => sum + convertRate(HERB_BY_ID[i.herb]) * i.count, 0)
  return { missing, value, cost, after: missing ? null : quotaConverted(s.inventory) - cost }
}

export function offerText(offer: CommissionOffer): string {
  return offerItems(offer).map((item) => `${HERB_BY_ID[item.herb].name} ×${item.count}`).join(' + ')
}

// 弹层渲染快照（由 GameState 直接派生）：月号/定额/库存均取自真实存档口径
export interface CommissionSnapshot {
  month: number
  offers: CommissionOffer[] // 本月选项（已接取时视图走「资格已用」分支，不再展示）
  acceptedThisMonth: boolean
  active: CommissionOffer | null
  quotaTarget: number
  inventory: Record<HerbId, number>
}

export function snapshot(s: GameState): CommissionSnapshot {
  const letter = letterOffer(s)
  return {
    month: monthOf(s.day),
    offers: letter ? [...fairOffers(s), letter, ...s.commissions.offers] : s.commissions.offers,
    acceptedThisMonth: s.commissions.acceptedThisMonth,
    active: s.commissions.active,
    quotaTarget: QUOTA_TARGET,
    inventory: s.inventory,
  }
}

// 按交付时的功法返种，不改已生成的委托或基础奖励。
function craneSeeds(s: GameState, offer: CommissionOffer) {
  if (!s.storyArts.includes('crane')) return []
  // 返还亲本供下一轮种植，杂交种本身仍须通过相融获得。
  return offerItems(offer).flatMap(({ herb }) => HYBRIDS.find(recipe => recipe.id === herb)?.parents ?? [herb])
}

export function craneGiftText(s: GameState, offer: CommissionOffer) {
  const seeds = craneSeeds(s, offer).map(id => HERB_BY_ID[id].name)
  if (offer.reward.kind === 'qi' || offer.reward.kind === 'dew') return `鹤信赠种 · ${[...new Set(seeds)].map(id => `${id} ×${seeds.filter(name => name === id).length}`).join('、')}`
  return seeds.length ? `鹤信另赠${seeds.map(name => `${name}种子 ×1`).join('、')}` : ''
}

export function offerRewardText(s: GameState, offer: CommissionOffer) {
  const reward = letterDetails(s, offer)?.benefit ?? fairDetails(s, offer)?.benefit ?? rewardText(offer.reward)
  return [reward, craneGiftText(s, offer)].filter(Boolean).join(' · ')
}

// 基础奖励数值由生成时定价而来。
export function rewardText(reward: CommissionReward): string {
  switch (reward.kind) {
    case 'dew':
      return `灵露补至 ${reward.amount} 滴`
    case 'qi':
      return `灵气 +${reward.amount}`
    case 'stones':
      return `灵石 +${reward.amount}`
    case 'contribution':
      return `贡献 +${reward.amount}`
    case 'insight':
      return `心得 +${reward.amount}`
    case 'seed':
      return `${HERB_BY_ID[reward.herb].name}种子 ×${reward.amount}`
  }
}
