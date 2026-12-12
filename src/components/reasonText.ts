// 动作失败原因 → 玩家可读文案（各功能文档「条件不足态」的统一出口）
import { MEDITATE_QI_EVERY, passQi } from '../game/constants'
import { meditationQi } from '../game/progression'
import type { GameState } from '../game/types'

export function qiSources(g: GameState) {
  const quiz = g.quizDaily.done ? '今日功课奖励已领' : `任务堂合格 +${passQi(g.gongfa)}（每日一次）`
  const night = g.storyArts.includes('night') && !g.tunaUsedToday && g.ap > 0 ? '吐纳 +1，' : ''
  return `${night}${quiz}，再加速 ${MEDITATE_QI_EVERY - g.meditationDays} 天聚灵 +${meditationQi(g)}`
}

export const REASON_TEXT: Record<string, string> = {
  REALM_LOCKED: '境界不足',
  NO_QI: '灵气不足，可通过每日功课或累计加速聚灵',
  NO_SEED: '种子库存不足，可去坊市购买',
  NO_HERB: '灵草库存不足',
  NOT_EMPTY: '该田已有作物',
  NO_AP: '行动力不足',
  NOT_MATURE: '尚未成熟',
  NO_CROP: '没有生长中的作物',
  FIELD_LIMIT: '已达当前境界灵田上限',
  HAS_CONFISCATED: '有被收回的灵田，需先赎回',
  NO_CONTRIBUTION: '贡献不足',
  NO_INSIGHT: '心得不足',
  NO_STONES: '灵石不足',
  ALREADY_DONE: '今日已完成',
  NO_HINTS: '今日提示已用完，明日再来',
  EXCEEDS_MONTH: '入定跨度超出本月剩余天数',
  LIBRARY_INSUFFICIENT: '当前词库无法组成 10 个不同单词',
  NO_DUE_WORDS: '这个词库暂无到期词',
  REVIEW_UNAVAILABLE: '暂时无法为该词库生成复习题，复习计划已保留',
  NOT_ENOUGH_QUOTA: '折算合计不足 15 株',
  NOT_ELIGIBLE: '当前不满足条件',
  INVALID_TARGET: '当前状态无法执行该操作',
  MAX_GONGFA: '功法已至最高层',
  TRIB_NOT_PENDING: '雷云未至——修为圆满后天劫方至',
  TRIB_IN_PROGRESS: '渡劫正在进行中',
  TRIB_NOT_IN_SESSION: '当前没有进行中的渡劫',
  INVALID_PHASE: '月末结算中，渡劫需等白日开劫',
  NO_SAVE: '没有找到存档',
  BAD_BASE64: '导码无效：不是合法的 Base64 文本',
  BAD_JSON: '导码无效：存档内容已损坏',
  BAD_VERSION: '导码版本不兼容',
  BAD_SHAPE: '导码无效：存档结构不完整',
  SAVE_CHANGED: '浏览器存档已有更新，请重新选择进度',
}
