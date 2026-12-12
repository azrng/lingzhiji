// 炼丹坊（DES-LINGZHIJI-ALCHEMY-001）：引擎侧实现（存档 v10）。开炼校验序固定
// （境界→炉位空→材料→灵石→灵气），任一失败零消耗；成丹即服不入库存，领取时比对 doneDay 生效。
// 炉位不随日终结算推进（endDay 无炉位管线）：入定批量推进 s.day 天然使 doneDay 相对提前。
import { ELIXIR_BY_ID, HERB_BY_ID, LETTER_COST, QUOTA_TARGET, type ElixirDef } from './constants'
import { commissionUse, monthOf, quotaProtected, quotaReserve } from './economy'
import { fairDetails } from './storyLetters'
import { addLog } from './log'
import { foundationLevel, gainCultivation } from './progression'
import type { AlchemyState, ElixirId, GameState, HerbId, ReasonCode } from './types'

// 空炉位状态：新档开局与 v9→v10 迁移共用
export function defaultAlchemy(): AlchemyState {
  return { brewing: null }
}

// 仅在开炉时确定丹期。晋升前已经开的炉仍按原日期成丹。
export function brewDays(s: GameState, id: ElixirId) {
  return Math.max(1, ELIXIR_BY_ID[id].days - (foundationLevel(s) >= 1 ? 1 : 0))
}

// 开炼条件判定（引擎校验与弹层禁用态同源）：境界→炉位→材料→灵石→灵气，返回首个不满足项
export function canBrew(s: GameState, id: ElixirId): ReasonCode | null {
  const def = ELIXIR_BY_ID[id]
  if (s.realm < def.realm) return 'REALM_LOCKED'
  if (s.alchemy.brewing) return 'ALREADY_DONE'
  for (const [herb, need] of Object.entries(def.herbs)) {
    if (s.inventory[herb as HerbId] < (need ?? 0)) return 'NO_HERB'
  }
  if (s.resources.stones < def.stones) return 'NO_STONES'
  if (s.resources.qi < def.qi) return 'NO_QI'
  return null
}

export function effectText(def: ElixirDef) {
  return `${def.effect.kind === 'cultivation' ? '修为' : '心得'} +${def.effect.amount}`
}

// 材料清单文案（开炼日志与弹层共用）：「青灵草×5、紫云芝×1」
export function materialsText(def: { herbs: Partial<Record<HerbId, number>> }): string {
  return Object.entries(def.herbs)
    .map(([herb, n]) => `${HERB_BY_ID[herb as HerbId].name}×${n}`)
    .join('、')
}

// 预览与实际开炉共用用量。先扣原料再计算花材预留，避免把花材算成可缴的余粮。
function consumeHerbs(stock: GameState['inventory'], def: ElixirDef) {
  for (const [herb, count] of Object.entries(def.herbs)) stock[herb as HerbId] -= count
}

export function brewPreview(s: GameState, id: ElixirId) {
  if (canBrew(s, id)) return null
  const def = ELIXIR_BY_ID[id]
  const inventory = { ...s.inventory }
  consumeHerbs(inventory, def)
  const before = quotaReserve(s).usable
  const after = quotaReserve({ ...s, inventory }).usable
  const used = commissionUse(s, def.herbs)
  const active = s.commissions.active
  const fair = active && fairDetails(s, active)
  const price = fair?.price ?? (active?.reward.kind === 'qi' ? LETTER_COST.stones : 0)
  const stones = s.resources.stones - def.stones
  const feeGap = Math.max(0, price - stones)
  const feeName = fair ? `「${fair.title}」` : '回信'
  // 首月免罚。其余月份在从足额变为不足、或护仓期继续消耗不足的储备时提醒。
  const quotaRisk = monthOf(s.day) > 1 && after < QUOTA_TARGET && (before >= QUOTA_TARGET || quotaProtected(s.day))
  const feeRisk = feeGap > 0 && s.resources.stones >= price
  return {
    after, before, used, stones, feeGap, feeName,
    confirm: !!used || feeRisk || quotaRisk,
  }
}

// 开炼：一次性扣除材料/灵石/灵气并占炉位（中途不可撤，炉位占用即成本）
export function brew(s: GameState, id: ElixirId): ReasonCode | null {
  const err = canBrew(s, id)
  if (err) return err
  const def = ELIXIR_BY_ID[id]
  consumeHerbs(s.inventory, def)
  s.resources.stones -= def.stones
  s.resources.qi -= def.qi
  const days = brewDays(s, id)
  s.alchemy.brewing = { recipe: id, doneDay: s.day + days }
  addLog(s, { kind: 'action', icon: '⚗️', title: `开炼 · ${def.name}`, text: `${materialsText(def)}，${def.stones} 灵石、${def.qi} 灵气，${days} 天后丹成` })
  return null
}

// 领取：成丹即服（修为走 gainCultivation 统一口，心得直接入账），炉位释放
export function collect(s: GameState): ReasonCode | null {
  const brewing = s.alchemy.brewing
  if (!brewing) return 'INVALID_TARGET'
  if (s.day < brewing.doneDay) return 'NOT_MATURE'
  const def = ELIXIR_BY_ID[brewing.recipe]
  s.alchemy.brewing = null
  if (def.effect.kind === 'cultivation') gainCultivation(s, def.effect.amount)
  else s.resources.insight += def.effect.amount
  addLog(s, { kind: 'settle', icon: '🔥', title: `丹成 · ${def.name}`, text: `${effectText(def)}（丹炉已空）` })
  return null
}
