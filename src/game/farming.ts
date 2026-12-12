// 灵田种植（farming.md + farming-depth.md）：全部函数在 engine 已克隆的 draft 上就地修改，返回失败原因或 null
import { DAILY_AP, FIELD_CAP, FIRST_MUTATION_AT, HARVEST_PRIME_BONUS, HARVEST_PRIME_CHANCE, HERB_BY_ID, HERB_ROOTS, HYBRIDS, MUTATION_RATE, MUTATION_STORIES, MUTATIONS, REDEEM_COST, TUNA_INSPIRED_CHANCE, seasonOf } from './constants'
import { monthOf, seedPrice, sellPrice } from './economy'
import { addLog } from './log'
import { foundationLevel, gainCultivation, qiCap } from './progression'
import type { Rng } from './rng'
import type { CodexEntry, Field, GameState, HerbId, ReasonCode } from './types'

// 生长期 = 基础天数 −（Lv2 凝神诀 1 天），最低 1 天
export const effDays = (herb: HerbId, gongfa: number) =>
  Math.max(1, HERB_BY_ID[herb].days - (gongfa >= 2 ? 1 : 0))

export function daysToMaturity(s: GameState, field: Field) {
  return field.status === 'mature' ? 0 : Math.max(1, effDays(field.herb!, s.gongfa) - (field.progress ?? 0))
}

// ---- 种田深化纯函数（farming-depth.md §3.2–3.4，供引擎结算与 UI 展示共用）----

// 相邻田（按 id 升序紧邻口径，§3.3）：田 id 差 1 且都存在
export function neighborFields(fields: Field[], fieldId: number): Field[] {
  return fields.filter((f) => Math.abs(f.id - fieldId) === 1)
}

// 相融按父本无序匹配；展示预兆与收获使用相同的相邻口径。
export function hybridForField(fields: Field[], fieldId: number, matureOnly = false) {
  const field = fields.find((f) => f.id === fieldId)
  if (!field?.herb || (field.status !== 'growing' && field.status !== 'mature')) return undefined
  if (matureOnly && field.status !== 'mature') return undefined
  return hybridPartner(fields, fieldId, field.herb, matureOnly)
}

// 两侧同种时，优先配已成熟的田。若都还在生长，提前提示更早成熟的那一株。
export function hybridPartner(fields: Field[], fieldId: number, herb: HerbId, matureOnly = false) {
  const neighbors = neighborFields(fields, fieldId)
  for (const recipe of HYBRIDS) {
    if (!recipe.parents.includes(herb)) continue
    const other = recipe.parents.find(id => id !== herb)
    const matches = neighbors.filter(n => n.herb === other && (n.status === 'mature' || (!matureOnly && n.status === 'growing')))
    const partner = matches.find(n => n.status === 'mature')
      ?? matches.sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0))[0]
    if (partner) return { ...recipe, partnerId: partner.id }
  }
}

export function harvestStatus(fields: Field[]) {
  const ready: number[] = []
  const waiting: number[] = []
  const paired: number[] = []
  for (const field of fields) {
    if (field.status !== 'mature') continue
    if (hybridForField(fields, field.id, true)) paired.push(field.id)
    else if (hybridForField(fields, field.id)) {
      waiting.push(field.id)
      continue
    }
    ready.push(field.id)
  }
  return { ready, waiting, paired }
}

export function waitingPartner(s: GameState, fieldId: number) {
  const pair = hybridForField(s.fields, fieldId)
  const neighbor = pair && s.fields.find(f => f.id === pair.partnerId)
  if (neighbor?.status === 'growing') return { field: neighbor.id, days: daysToMaturity(s, neighbor) }
}

// 物候修正：适季 +1 / 反季 −1 / 灵韵全季 0（§3.4）
export function seasonAdj(herb: HerbId, month: number): number {
  const def = HERB_BY_ID[herb]
  if (def.allSeason) return 0
  return def.seasons.includes(seasonOf(month)) ? 1 : -1
}

// 地力修正：贫瘠 −1 / 常沃 0 / 肥沃 +1（§3.2）
export function fertilityAdj(fertility: number): number {
  return fertility - 1
}

// 喜阴邻作加成：紫云芝相邻高秆（赤髓参/龙血藤/九叶莲）时 +1（§3.3，播种时快照）
const TALL: HerbId[] = ['chisui', 'longxue', 'jiuye']
export function shadeAdj(fields: Field[], fieldId: number, herb: HerbId): number {
  if (!HERB_BY_ID[herb].shade) return 0
  return neighborFields(fields, fieldId).some((n) => n.herb && TALL.includes(n.herb)) ? 1 : 0
}

// 驱虫护邻：目标田相邻有生长中/成熟的驱虫灵草（§3.3，事件结算时判定）
export function insectWard(fields: Field[], fieldId: number): HerbId | undefined {
  return neighborFields(fields, fieldId).find((n) =>
    (n.status === 'growing' || n.status === 'mature') && n.herb && HERB_BY_ID[n.herb].insectWard)?.herb
}

// 灵草入账收口（herb-codex.md §3.3，T56）：任何库存增加统一走此入口并置图鉴解锁（口径「获得过」）
export function gainHerb(s: GameState, herb: HerbId, n: number): void {
  s.inventory[herb] += n
  s.codex[herb].unlocked = true
}

export function harvestYield(units: number, gongfa: number) {
  return Math.ceil(units * (gongfa >= 3 ? 1.15 : 1))
}

// 只在成功播种时锁定这一茬。季节变化、缺水和虫害都不会抹去已经得到的保底。
export function seasonalMutation(s: GameState, field: Field, herb: HerbId) {
  if (s.realm < 9 || field.status !== 'empty' || field.fertility !== 2 || field.lastCrop === herb) return false
  const entry = s.codex[herb]
  return entry.harvested > 0 && !entry.mutants && seasonAdj(herb, monthOf(s.day)) >= 0
    && !s.fields.some(f => f.herb === herb && f.mutationGuaranteed)
}

// 仅固氮草真正换茬才能养地，深根灵植连作不损地力。预估和收获共用。
export function nextFertility(field: Field, herb: HerbId) {
  const def = HERB_BY_ID[herb]
  if (def.nitrogen && field.lastCrop && field.lastCrop !== herb) return Math.min(2, field.fertility + 1)
  if (field.lastCrop === herb && !def.nitrogen && !def.deepRoot) return Math.max(0, field.fertility - 1)
  return field.fertility
}

// 已锁定的保底至少多收一株，不把随机上品或其它田的未来收成算进来。
export function fieldEstimate(field: Field, gongfa: number) {
  return harvestYield(field.curYield ?? 0, gongfa) + (field.mutationGuaranteed ? 1 : 0)
}

// 播种前后都按本田的地力、当季与邻作快照计算。随机增减和未来行情不计入估值。
export function plantEstimate(s: GameState, field: Field, herb: HerbId) {
  const def = HERB_BY_ID[herb]
  // 《窗前四季》只抵消减产，适播季与异株保底仍用真实物候。
  const rawSeason = seasonAdj(herb, monthOf(s.day))
  const season = rawSeason < 0 && s.storyArts.includes('seasons') ? 0 : rawSeason
  const shade = shadeAdj(s.fields, field.id, herb)
  const units = Math.max(1, def.yield + fertilityAdj(field.fertility) + season + shade)
  const guaranteed = seasonalMutation(s, field, herb)
  const yieldCount = harvestYield(units, s.gongfa) + (guaranteed ? 1 : 0)
  const price = sellPrice(s, herb)
  const value = yieldCount * price
  // 灵露最多催到还差一天成熟，未用完的留给下一块田。
  const days = effDays(herb, s.gongfa)
  const dew = Math.min(s.letterDew, days - 1)
  return { units, season, shade, dew, days: days - dew, yieldCount, price, value, guaranteed, fertility: nextFertility(field, herb), net: def.hybrid ? null : value - seedPrice(s, herb) }
}

export function plantingQi(s: GameState, herb: HerbId) {
  const def = HERB_BY_ID[herb]
  return def.hybrid && foundationLevel(s) >= 3 ? Math.max(1, def.qi - 1) : def.qi
}

// 先结算本次相融，再入账修为，确保田格预览与收获所得一致。
export function hybridSeedCount(s: GameState, id: HerbId) {
  const base = !s.codex[id].unlocked || foundationLevel(s) >= 2 ? 2 : 1
  return base + (s.storyArts.includes('river') ? 1 : 0)
}

// 播种：校验顺序固定（空田→境界→灵气→种子），任一失败零消耗（PRD §16.6）
export function plant(s: GameState, fieldId: number, herb: HerbId): ReasonCode | null {
  const field = s.fields.find((f) => f.id === fieldId)
  if (!field || field.status !== 'empty') return 'NOT_EMPTY'
  const def = HERB_BY_ID[herb]
  if (s.realm < def.realm) return 'REALM_LOCKED'
  const qi = plantingQi(s, herb)
  if (s.resources.qi < qi) return 'NO_QI'
  if (s.seeds[herb] < 1) return 'NO_SEED'
  const { season: sAdj, shade: aAdj, units, guaranteed, dew, days } = plantEstimate(s, field, herb)
  s.resources.qi -= qi
  s.seeds[herb] -= 1
  field.status = 'growing'
  field.herb = herb
  field.progress = dew
  s.letterDew -= dew
  // 产量三源修正（farming-depth.md §3.2）：地力 + 物候 + 邻作，播种时快照，最低 1
  field.shadeBoost = aAdj > 0
  field.curYield = units
  field.dry = 0
  field.halved = false
  if (guaranteed) field.mutationGuaranteed = true
  else delete field.mutationGuaranteed
  delete field.refundSeed
  // 修正来源附注（教学口径：让玩家看见为什么多一株/少一株）
  const notes: string[] = []
  if (dew) notes.push(`灵露催长 ${dew} 天`)
  if (guaranteed) notes.push('肥沃田应季换种，收获必出变异')
  if (qi < def.qi) notes.push('筑基圆满省 1 灵气')
  if (!def.allSeason) notes.push(sAdj > 0 ? '当令 +1' : sAdj === 0 ? '窗前四季 · 反季免减产' : '反季 −1')
  if (field.fertility === 2) notes.push('地力肥沃 +1')
  if (field.fertility === 0) notes.push('地力贫瘠 −1')
  if (aAdj > 0) notes.push('高秆相生 +1')
  addLog(s, {
    kind: 'action',
    icon: '🌱',
    title: `播种 · ${def.name}`,
    text: `${fieldId} 号田，需 ${days} 天成熟${notes.length ? `（${notes.join('，')}）` : ''}`,
  })
  return null
}

// 浇灌：1 AP，全田当日免缺水并清零缺水计数（含当日新播种的田）
export function water(s: GameState): ReasonCode | null {
  if (s.wateredToday) return 'ALREADY_DONE'
  if (s.ap < 1) return 'NO_AP'
  s.ap -= 1
  s.wateredToday = true
  for (const f of s.fields) if (f.status === 'growing') f.dry = 0
  addLog(s, { kind: 'action', icon: '💧', title: '浇灌灵田', text: '全田今日免缺水' })
  return null
}

// 故事只读已获得的异株，旧档不必重新收集，也不因重复收获而重复解锁。
export function mutationStories(s: GameState) {
  return MUTATION_STORIES.map(({ herbs, title, text, art, perk }) => {
    const missing = herbs.filter(id => !s.codex[id].mutants)
    const known = missing.filter(id => s.codex[id].unlocked).map(id => HERB_BY_ID[id].name)
    const unknown = missing.length - known.length
    if (unknown) known.push(`${unknown} 种未发现的灵植`)
    return {
      hybrid: herbs[0], art, perk, title, herbs, missing, missingText: known.join('、'),
      studied: s.storyArts.includes(art), text: missing.length ? null : text,
    }
  })
}

// 旧档已超过门槛时，下次有收成即兑现。事件送草和相融赠种不累计。
export function firstMutationRemaining(entry: CodexEntry): number | null {
  return entry.mutants > 0 ? null : Math.max(1, FIRST_MUTATION_AT - entry.harvested)
}

// 收获：1 AP/块；产量顺序（farming.md §3.7）：事件→缺水已在日终处理，收获时应用功法加成；
// 取整后掷上品（PRD §6）：20% 概率灵性涌现额外 +1 株。
// 地力透支修为减半已随 T49 时间解耦删除（real-day.md §3.5 移除）
export function harvest(s: GameState, fieldId: number, rng: Rng): ReasonCode | null {
  const field = s.fields.find((f) => f.id === fieldId)
  if (!field || field.status !== 'mature') return 'NOT_MATURE'
  if (s.ap < 1) return 'NO_AP'
  s.ap -= 1
  const def = HERB_BY_ID[field.herb!]
  const base = harvestYield(field.curYield!, s.gongfa)
  const prime = rng.next() < HARVEST_PRIME_CHANCE ? HARVEST_PRIME_BONUS : 0
  // 稀有变异（herb-codex.md §3.2，T56）：逐株独立判定 3% 出变异株（每株收获量 +1 即时兑现，
  // 存档 rngState 确定性）；灵田异变奇遇保底至少 1。田对象收获时整体重建，保底标记随之清除
  const units = base + prime
  let mutants = 0
  for (let i = 0; i < units; i++) if (rng.next() < MUTATION_RATE) mutants++
  const entry = s.codex[def.id]
  const remaining = firstMutationRemaining(entry)
  if (field.mutationGuaranteed || (remaining !== null && units >= remaining)) mutants = Math.max(mutants, 1)
  const discovered = remaining !== null && mutants > 0
  const got = units + mutants
  const expGain = Math.ceil(def.exp * got)
  gainHerb(s, field.herb!, got) // 图鉴解锁（口径「获得过」）
  entry.harvested += got
  entry.mutants += mutants
  if (discovered) {
    const variant = MUTATIONS[def.id]
    const story = mutationStories(s).find(item => item.text && item.herbs.includes(def.id))
    const unlocked = story ? ` 《${story.title}》已成篇，可到洞府图鉴阅读。` : ''
    const complete = Object.values(s.codex).every(c => c.mutants > 0)
    addLog(s, { kind: 'event', icon: '✨', title: `图鉴新录 · ${variant.name}`, text: variant.note + unlocked + (complete ? ' 异株图鉴已集齐！' : '') })
  }
  const hybrid = hybridForField(s.fields, fieldId, true)
  if (hybrid) {
    const amount = hybridSeedCount(s, hybrid.id)
    s.seeds[hybrid.id] += amount
    s.codex[hybrid.id].unlocked = true
    const roots = hybrid.parents.map((id) => `${HERB_BY_ID[id].name}（${HERB_ROOTS[id]?.root} ${HERB_ROOTS[id]?.meaning}）`).join('与')
    addLog(s, { kind: 'event', icon: '✨', title: `灵植相融 · ${HERB_BY_ID[hybrid.id].name}`, text: `${roots}相融，获得种子 ×${amount}${s.realm < 9 ? '（筑基后可播种）' : ''}` })
  }
  const nextFert = nextFertility(field, def.id)
  // 突破会改变定向行情，按收获后能实际卖出的单价估值。
  gainCultivation(s, expGain)
  addLog(s, {
    kind: 'action',
    icon: '🌾',
    title: `收获 · ${def.name}`,
    text: `+${got} 株，修为 +${expGain}，市值 ≈${got * sellPrice(s, def.id)} 灵石${mutants ? `，✨ 异变灵株 +${mutants}` : ''}${prime ? '，灵性涌现 +1 上品' : ''}${nextFert !== field.fertility ? `，地力${nextFert > field.fertility ? '提升' : '下降'}` : ''}`,
  })
  // 清茬但保留田属性（fertility / lastCrop 是田的属性，§5）；lastCrop 更新为本茬
  s.fields[s.fields.indexOf(field)] = { id: field.id, status: 'empty', fertility: nextFert, lastCrop: field.herb }
  return null
}

export const irrigationDays = (s: GameState) =>
  (s.gongfa >= 5 ? 2 : 1) * (s.pendingTomorrow.infusionDouble ? 2 : 1)

// 灵气灌注：0 AP，1 灵气，全部生长中田 +N 天（Lv5 +1、灵泉翻倍），达成熟立即停驻
export function irrigate(s: GameState): ReasonCode | null {
  if (!s.fields.some((f) => f.status === 'growing')) return 'NO_CROP'
  if (s.resources.qi < 1) return 'NO_QI'
  s.resources.qi -= 1
  const per = irrigationDays(s)
  const mature = applyGrowth(s, per)
  const reached = mature.length ? `，${mature.join('、')} 号田成熟` : ''
  const bonus = s.pendingTomorrow.infusionDouble ? '（灌注翻倍）' : ''
  addLog(s, { kind: 'action', icon: '🔮', title: '灵气灌注', text: `灵气 −1，生长最多 +${per} 天${bonus}${reached}` })
  return null
}

// 修炼吐纳：1 AP，每日 1 次，修为 +1
// 吐纳：1 AP，修为 +1；15% 灵光一闪额外 +1（T61 趣味走查 P1-c：纯固定按钮改带小惊喜的随机）
export function tuna(s: GameState, rng: Rng): ReasonCode | null {
  if (s.tunaUsedToday) return 'ALREADY_DONE'
  if (s.ap < 1) return 'NO_AP'
  s.ap -= 1
  s.tunaUsedToday = true
  const inspired = rng.next() < TUNA_INSPIRED_CHANCE
  const gain = 1 + (inspired ? 1 : 0)
  let night = ''
  if (s.storyArts.includes('night')) night = gainQi(s, 1) ? ' · 夜读（灵气已满）' : ' · 夜读灵气 +1'
  addLog(s, { kind: 'action', icon: '🧘', title: '修炼吐纳', text: `修为 +${gain}${inspired ? '（灵光一闪）' : ''}${night}` })
  gainCultivation(s, gain)
  return null
}

// 赎回被收回灵田：100 贡献（地力与茬口保留，farming-depth.md §5）
export function reclaim(s: GameState, fieldId: number): ReasonCode | null {
  const field = s.fields.find((f) => f.id === fieldId)
  if (!field || field.status !== 'confiscated') return 'INVALID_TARGET'
  if (s.resources.contribution < REDEEM_COST) return 'NO_CONTRIBUTION'
  s.resources.contribution -= REDEEM_COST
  s.fields[s.fields.indexOf(field)] = { id: field.id, status: 'empty', fertility: field.fertility, lastCrop: field.lastCrop }
  addLog(s, { kind: 'settle', icon: '🔓', title: '赎回灵田', text: `${fieldId} 号田重归名下（贡献 −${REDEEM_COST}）` })
  return null
}

// 开荒：2 AP；有被收回田时必须先赎回（farming.md §3.6）；新田地力常沃
export function reclaimLand(s: GameState): ReasonCode | null {
  if (s.fields.some((f) => f.status === 'confiscated')) return 'HAS_CONFISCATED'
  if (s.fields.length >= FIELD_CAP[s.realm]) return 'FIELD_LIMIT'
  if (s.ap < 2) return 'NO_AP'
  s.ap -= 2
  const id = Math.max(...s.fields.map((f) => f.id)) + 1
  s.fields.push({ id, status: 'empty', fertility: 1 })
  addLog(s, { kind: 'action', icon: '⛏️', title: '开荒', text: `新辟 ${id} 号灵田` })
  return null
}

// 自然生长、灌注和灌注预览共用成熟判定，只返回本次新成熟的田号。
export function applyGrowth(s: Pick<GameState, 'fields' | 'gongfa'>, days = 1) {
  const mature: number[] = []
  for (const f of s.fields) {
    if (f.status !== 'growing') continue
    const total = effDays(f.herb!, s.gongfa)
    f.progress = Math.min(f.progress! + days, total)
    if (f.progress === total) {
      f.status = 'mature'
      mature.push(f.id)
    }
  }
  return mature
}

const DROUGHT_DAYS = 3
const dryYield = (field: Field) => Math.ceil(field.curYield! / 2)

// 只估算今晚不浇水且未成熟时的损失。先减基础产量，再计入功法和已锁定的异株。
export function droughtForecast(s: GameState, field: Field) {
  if (s.wateredToday || field.status !== 'growing' || field.halved || HERB_BY_ID[field.herb!].wet) return null
  if ((field.dry ?? 0) + 1 < DROUGHT_DAYS) return null
  const before = fieldEstimate(field, s.gongfa)
  const after = fieldEstimate({ ...field, curYield: dryYield(field) }, s.gongfa)
  if (before === after) return null
  return { before, after, loss: before - after, dueTonight: daysToMaturity(s, field) === 1 }
}

// 日终缺水结算（core-loop.md 步骤 4）：连续 3 天减半一次，0 不恢复；成熟后不累计；
// 喜湿特质（凝露花）免疫缺水累计与减产（farming-depth.md §3.1）。
// dryExempt：入定闭关期灵泉阵护田，不累计也不减产（T54 实玩修复——原口径下「入定至下次成熟」
// 必然 ≥3 天无法浇灌，推荐流程自带减产惩罚）
export function applyDrought(s: GameState, dryExempt = false): void {
  if (dryExempt || s.wateredToday) return
  let thirsty = 0
  for (const f of s.fields) {
    if (f.status !== 'growing' || HERB_BY_ID[f.herb!].wet) continue
    thirsty++
    f.dry! += 1
    if (f.dry! >= DROUGHT_DAYS && !f.halved) {
      const before = fieldEstimate(f, s.gongfa)
      f.curYield = dryYield(f)
      f.halved = true
      f.dry = 0
      const after = fieldEstimate(f, s.gongfa)
      const change = before > after ? `预计产量 ${before} → ${after} 株` : '预计产量未变'
      addLog(s, { kind: 'event', icon: '⚠️', title: before > after ? '缺水减产' : '连续缺水', text: `${f.id} 号田连续缺水，${change}` })
    }
  }
  if (thirsty > 0) {
    addLog(s, { kind: 'event', icon: '🥵', title: '今日未浇灌', text: `${thirsty} 块生长中田缺水 +1 天` })
  }
}

// 每日重置（core-loop.md 步骤 6）
export function resetDaily(s: GameState): void {
  s.ap = DAILY_AP
  s.wateredToday = false
  s.tunaUsedToday = false
}

// 灵气入账（统一出口：上限截断，溢出丢弃并返回溢出量供文案）
export function gainQi(s: GameState, amount: number): number {
  const before = s.resources.qi
  s.resources.qi = Math.min(qiCap(s.realm), before + amount)
  return before + amount - s.resources.qi
}
