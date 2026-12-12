// 境界修行：修为入账唯一入口、自动突破、派生上限（progression.md）
import { MUTATION_STORIES, QI_CAP, REALM_EXP, REALM_NAMES, STORY_COST, STORY_EXP } from './constants'
import { addLog } from './log'
import type { GameState, ReasonCode, StoryArt } from './types'

// 派生上限不入档，只由 realm 计算（architecture.md §5）
export const qiCap = (realm: number) => QI_CAP[realm]

// 筑基内的阶段只读累计修为，旧档直接生效，跨段也不改大境界编号或重放渡劫。
const FOUNDATION = [
  { name: '筑基初期', exp: REALM_EXP[9], perk: '每日功课答对单词可得修为' },
  { name: '筑基中期', exp: 900, perk: '开炉少炼 1 天' },
  { name: '筑基后期', exp: 1800, perk: '相融基础产量增至 2 枚种子' },
  { name: '筑基圆满', exp: 3200, perk: '杂交草播种少耗 1 灵气' },
]

export function foundationLevel(g: GameState) {
  if (g.realm < 9) return -1
  let level = 0
  while (level + 1 < FOUNDATION.length && g.cultivation >= FOUNDATION[level + 1].exp) level++
  return level
}

export function realmProgress(g: GameState) {
  const level = foundationLevel(g)
  const stage = FOUNDATION[level]
  const nextStage = stage ? FOUNDATION[level + 1] : undefined
  const start = stage?.exp ?? REALM_EXP[g.realm]
  const next = stage ? nextStage?.exp : REALM_EXP[g.realm + 1]
  const pct = next ? Math.max(0, Math.min(100, Math.floor(100 * (g.cultivation - start) / (next - start)))) : 100
  const hint = nextStage ? `${nextStage.name} · ${nextStage.perk}` : stage?.perk
  return { name: stage?.name ?? REALM_NAMES[g.realm], next, pct, hint }
}

// 修为入账：累计只增不减；跨越阈值自动突破（连跳合并为一条日志）。
// 筑基门拦截（DES-LINGZHIJI-TRIBULATION-001 §3.1，随存档 v12）：修为 520 且天劫未渡时
// 停在练气九层、置雷云压顶（pending）——筑基只能经渡劫会话达成，realm=9 由渡劫结算直置
export function gainCultivation(s: GameState, amount: number): void {
  if (amount <= 0) return
  const before = foundationLevel(s)
  s.cultivation += amount
  const level = foundationLevel(s)
  if (level > before) {
    const perks = FOUNDATION.slice(before + 1, level + 1).map(stage => stage.perk)
    addLog(s, { kind: 'breakthrough', icon: '✨', title: `突破${FOUNDATION[level].name}`, text: perks.join('，') })
  }
  const from = s.realm
  while (s.realm < 8 && s.cultivation >= REALM_EXP[s.realm + 1]) s.realm++
  if (s.realm !== from) {
    addLog(s, {
      kind: 'breakthrough',
      icon: '✨',
      title: `突破${REALM_NAMES[s.realm]}`,
      text: '水到渠成，灵台清明',
    })
  }
  // 雷云压顶只触发一次：pending/done 态下继续入账只累计修为，不重复出日志
  if (s.realm === 8 && s.tribulation.status === 'none' && s.cultivation >= REALM_EXP[9]) {
    s.tribulation.status = 'pending'
    addLog(s, {
      kind: 'event',
      icon: '⚡',
      title: '雷云压顶',
      text: '修为圆满，天劫将至——渡过九道劫雷，方可筑基',
    })
  }
}

// 同一份条件用于参悟及读档。图鉴只记发现情况，不把已成篇误当作已付费。
export function storyForStudy(s: GameState, art: StoryArt) {
  if (s.realm < 9 || s.gongfa < 5) return
  const story = MUTATION_STORIES.find(item => item.art === art)
  if (story?.herbs.every(id => s.codex[id].mutants > 0)) return story
}

export function studyShortfall({ resources }: GameState) {
  return {
    stones: Math.max(0, STORY_COST.stones - resources.stones),
    insight: Math.max(0, STORY_COST.insight - resources.insight),
    contribution: Math.max(0, STORY_COST.contribution - resources.contribution),
  }
}

export function canStudyAny(s: GameState) {
  if (s.realm < 9 || s.gongfa < 5 || Object.values(studyShortfall(s)).some(Boolean)) return false
  return MUTATION_STORIES.some(({ art }) => !s.storyArts.includes(art) && storyForStudy(s, art))
}

export function studyStory(s: GameState, art: StoryArt): ReasonCode | null {
  const story = storyForStudy(s, art)
  if (!story) return 'NOT_ELIGIBLE'
  if (s.storyArts.includes(art)) return 'ALREADY_DONE'
  const short = studyShortfall(s)
  if (short.stones) return 'NO_STONES'
  if (short.insight) return 'NO_INSIGHT'
  if (short.contribution) return 'NO_CONTRIBUTION'
  const r = s.resources
  r.stones -= STORY_COST.stones
  r.insight -= STORY_COST.insight
  r.contribution -= STORY_COST.contribution
  s.storyArts.push(art)
  addLog(s, { kind: 'action', icon: '📖', title: `参悟《${story.title}》`, text: `修为 +${STORY_EXP} · ${story.perk}` })
  gainCultivation(s, STORY_EXP)
  return null
}

export function meditationQi(s: GameState) {
  return s.storyArts.includes('moon') ? 2 : 1
}

// 资源下限 0 钳制（PRD §5.4）；灵气上限溢出丢弃由各结算点显式处理
export function clampResources(s: GameState): void {
  const r = s.resources
  r.stones = Math.max(0, r.stones)
  r.contribution = Math.max(0, r.contribution)
  r.insight = Math.max(0, r.insight)
  s.cultivation = Math.max(0, s.cultivation)
}
