// 境界修行：修为入账唯一入口、自动突破、派生上限（progression.md）
import { QI_CAP, REALM_EXP, REALM_NAMES } from './constants'
import { addLog } from './log'
import type { GameState } from './types'

// 派生上限不入档，只由 realm 计算（architecture.md §5）
export const qiCap = (realm: number) => QI_CAP[realm]

// 修为入账：累计只增不减；跨越阈值自动突破（连跳合并为一条日志）。
// 筑基门拦截（DES-LINGZHIJI-TRIBULATION-001 §3.1，随存档 v12）：修为 520 且天劫未渡时
// 停在练气九层、置雷云压顶（pending）——筑基只能经渡劫会话达成，realm=9 由渡劫结算直置
export function gainCultivation(s: GameState, amount: number): void {
  if (amount <= 0) return
  s.cultivation += amount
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

// 资源下限 0 钳制（PRD §5.4）；灵气上限溢出丢弃由各结算点显式处理
export function clampResources(s: GameState): void {
  const r = s.resources
  r.stones = Math.max(0, r.stones)
  r.contribution = Math.max(0, r.contribution)
  r.insight = Math.max(0, r.insight)
  s.cultivation = Math.max(0, s.cultivation)
}
