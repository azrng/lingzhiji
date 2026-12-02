import { offerItems } from './commissions'
import { HERB_BY_ID, HERBS, QUOTA_TARGET } from './constants'
import { convertRate, dayInMonth, emergencyEligible, seedPrice } from './economy'
import type { GameState } from './types'

export interface JourneyTip { id: string; text: string; action: string }
export interface FirstJourney { step: number; total: number; title: string; description: string; action: string }

// 提示只读取已有状态，库存和定额口径与大殿、委托界面保持一致。
export function journeyGuidance(g: GameState): { firstJourney: FirstJourney | null; firstAction: string; tips: JourneyTip[] } {
  const tips: JourneyTip[] = []
  if (g.encounter.pendingChoice) tips.push({ id: 'encounter', text: '有一份机缘等待抉择，处理后时间继续流转。', action: '处理机缘' })
  const mature = g.fields.filter((field) => field.status === 'mature').length
  if (mature) tips.push({ id: 'mature', text: `${mature} 块灵田已成熟，${g.ap ? '等待收获' : '行动力恢复后可收获'}。`, action: '查看灵田' })
  const monthDay = dayInMonth(g.day)
  const quota = HERBS.reduce((sum, herb) => sum + g.inventory[herb.id] * convertRate(herb), 0)
  if (monthDay >= 25 && quota < QUOTA_TARGET) {
    tips.push({ id: 'quota', text: `距月末 ${30 - monthDay} 天，定额还差 ${QUOTA_TARGET - quota} 当量。`, action: '查看定额' })
  }
  if (g.commissions.active) {
    const missing = offerItems(g.commissions.active).map((item) => ({ ...item, short: Math.max(0, item.count - g.inventory[item.herb]) })).filter((item) => item.short > 0)
    const text = missing.length ? `委托还差 ${missing.map((item) => `${HERB_BY_ID[item.herb].name} ${item.short} 株`).join('、')}。` : '委托材料已备齐，可以交付。'
    tips.push({ id: 'commission', text, action: '查看委托' })
  }

  let firstJourney: FirstJourney | null = null
  let firstAction = ''
  if (g.tutorialDone && !g.firstJourney.dismissed) {
    if (g.firstJourney.harvested) {
      firstJourney = { step: 4, total: 4, title: '为收成安排去处', description: '月末定额从仓库灵草中缴纳；留意储备后，可到坊市出售多余收成。', action: '知道了' }
      firstAction = 'finish'
    } else if (mature) {
      firstJourney = { step: 3, total: 4, title: '收获成熟的灵草', description: g.ap > 0 ? '灵草已成熟，前往灵田收获。' : '灵草已成熟，行动力不足；进入次日后再收获。', action: g.ap > 0 ? '查看灵田' : '查看时间' }
      firstAction = g.ap > 0 ? 'field' : 'time'
    } else if (g.fields.some((field) => field.status === 'growing')) {
      firstJourney = { step: 3, total: 4, title: '等待灵草成熟', description: '灵草会随游戏日生长；可使用加速时光，或照料灵田等待成熟。', action: '查看时间' }
      firstAction = 'time'
    } else if (!g.fields.some((field) => field.status === 'empty')) {
      firstJourney = { step: 2, total: 4, title: '准备可播种的灵田', description: '目前没有空田；请先查看灵田状态。', action: '查看灵田' }
      firstAction = 'field'
    } else {
      const usable = HERBS.filter((herb) => herb.realm <= g.realm && g.seeds[herb.id] > 0)
      if (!usable.length) {
        const emergency = emergencyEligible(g)
        const affordable = HERBS.some((herb) => !herb.hybrid && herb.realm <= g.realm && g.resources.stones >= seedPrice(g, herb.id))
        firstJourney = { step: 2, total: 4, title: '先准备一枚灵种', description: emergency ? '当前符合应急领种条件，可领取青灵草种子。' : affordable ? '目前没有可种的种子，可前往坊市购买。' : '目前没有可种的种子；查看仓库和坊市，安排资源后再播种。', action: emergency ? '查看应急领种' : '前往坊市' }
        firstAction = emergency ? 'global' : 'market'
      } else if (!usable.some((herb) => herb.qi <= g.resources.qi)) {
        const qiDescription = !g.quizDaily.done ? '完成任务堂可获得灵气，答错也能得到一份奖励。'
          : g.encounter.pendingChoice ? '今日任务奖励已领，请先处理待决机缘，再安排时间获取灵气。'
          : monthDay >= 29 ? '今日任务奖励已领，月末临近；请先准备结算，再安排时间获取灵气。'
          : '今日任务奖励已领；加速时光每满三天可聚集一点灵气，也可等待其他机缘。'
        firstJourney = { step: 1, total: 4, title: '先积攒灵气', description: qiDescription, action: !g.quizDaily.done ? '前往任务堂' : g.encounter.pendingChoice ? '处理机缘' : '查看时间' }
        firstAction = !g.quizDaily.done ? 'quiz' : g.encounter.pendingChoice ? 'encounter' : 'time'
      } else {
        firstJourney = { step: 2, total: 4, title: '种下第一株灵草', description: '灵气和种子已备好，点击空田选择可以播种的灵植。', action: '查看灵田' }
        firstAction = 'field'
      }
    }
  }
  return { firstJourney, firstAction, tips: tips.slice(0, 3) }
}
