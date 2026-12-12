import { offerItems } from './commissions'
import { HERB_BY_ID, HERBS, HYBRIDS, QUOTA_TARGET } from './constants'
import { convertRate, dayInMonth, emergencyEligible, seedPrice } from './economy'
import { harvestStatus } from './farming'
import type { GameState } from './types'

export interface JourneyTip { id: string; text: string; action: string }
export interface FirstJourney { step: number; total: number; title: string; description: string; action: string }

// 筑基后只在空闲时提示下一种尚未培育的灵植。已在田里生长的品种不重复催种。
function hybridGoal(g: GameState): string | null {
  const unfinished = HYBRIDS.filter(({ id }) => !g.codex[id].harvested)
  const remaining = unfinished.filter(({ id }) => !g.fields.some(f => f.herb === id))
  const seed = remaining.find(({ id }) => g.seeds[id] > 0)
  const progress = `杂交灵植已培育 ${HYBRIDS.length - unfinished.length}/${HYBRIDS.length}。`
  if (seed) return `${progress}试着种下${HERB_BY_ID[seed.id].name}，收获后计入培育。`
  // 优先利用田里已有的父本，双亲已种在一起时由田格提示等待。
  const pair = remaining.find(({ parents }) => parents.some(id => g.fields.some(f => f.herb === id))) ?? remaining[0]
  if (!pair) return null
  const [a, b] = pair.parents
  if (g.fields.some(f => f.herb === a && g.fields.some(n => n.herb === b && Math.abs(n.id - f.id) === 1))) {
    return `${progress}等${HERB_BY_ID[a].name}与${HERB_BY_ID[b].name}都成熟后，收一株即可相融。`
  }
  return `${progress}试着把${HERB_BY_ID[a].name}与${HERB_BY_ID[b].name}种在编号相连的田里。`
}

// 提示只读取已有状态，库存和定额口径与大殿、委托界面保持一致。
export function journeyGuidance(g: GameState): { firstJourney: FirstJourney | null; firstAction: string; tips: JourneyTip[] } {
  const tips: JourneyTip[] = []
  if (g.encounter.pendingChoice) tips.push({ id: 'encounter', text: '有一份机缘等待抉择，处理后时间继续流转。', action: '处理机缘' })
  const { ready, waiting, paired } = harvestStatus(g.fields)
  const waitingText = waiting.length ? `${waiting.join('、')} 号田请等邻株成熟再收` : ''
  const ordinary = ready.filter(id => !paired.includes(id))
  const readyText = [
    paired.length && `${paired.join('、')} 号田可相融`,
    ordinary.length && (waiting.length || paired.length ? `${ordinary.join('、')} 号田已成熟` : `${ordinary.length} 块灵田已成熟`),
  ].filter(Boolean).join('，')
  if (ready.length || waiting.length) {
    const collect = ready.length ? readyText + (g.ap ? '，等待收获' : '，行动力恢复后可收获') : ''
    tips.push({ id: 'mature', text: [collect, waitingText].filter(Boolean).join('。') + '。', action: '查看灵田' })
  }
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
      firstJourney = { step: 4, total: 4, title: '为收成安排去处', description: `仓库已备 ${quota}/${QUOTA_TARGET} 当量，${quota < QUOTA_TARGET ? '继续种植可补足定额。' : '多余收成可去坊市出售。'}`, action: '知道了' }
      firstAction = 'finish'
    } else if (ready.length) {
      firstJourney = { step: 3, total: 4, title: '收获成熟的灵草', description: g.ap > 0 ? `可收获 ${ready.join('、')} 号田。` : '灵草已成熟，行动力不足；进入次日后再收获。', action: g.ap > 0 ? '查看灵田' : '查看时间' }
      firstAction = g.ap > 0 ? 'field' : 'time'
    } else if (waiting.length) {
      firstJourney = { step: 3, total: 4, title: '等候灵植相融', description: '两株都成熟时，收获其中一株可得杂交种。', action: '查看时间' }
      firstAction = 'time'
    } else if (g.fields.some((field) => field.status === 'growing')) {
      firstJourney = { step: 2, total: 4, title: '等待灵草成熟', description: '浇灌可防减产，加速时光可提前收获。', action: '查看时间' }
      firstAction = 'time'
    } else if (!g.fields.some((field) => field.status === 'empty')) {
      firstJourney = { step: 1, total: 4, title: '准备可播种的灵田', description: '目前没有空田；请先查看灵田状态。', action: '查看灵田' }
      firstAction = 'field'
    } else {
      const usable = HERBS.filter((herb) => herb.realm <= g.realm && g.seeds[herb.id] > 0)
      if (!usable.length) {
        const emergency = emergencyEligible(g)
        const affordable = HERBS.some((herb) => !herb.hybrid && herb.realm <= g.realm && g.resources.stones >= seedPrice(g, herb.id))
        firstJourney = { step: 1, total: 4, title: '先准备一枚灵种', description: emergency ? '当前符合应急领种条件，可领取青灵草种子。' : affordable ? '目前没有可种的种子，可前往坊市购买。' : '目前没有可种的种子；查看仓库和坊市，安排资源后再播种。', action: emergency ? '查看应急领种' : '前往坊市' }
        firstAction = emergency ? 'global' : 'market'
      } else if (!usable.some((herb) => herb.qi <= g.resources.qi)) {
        const qiDescription = !g.quizDaily.done ? '任务堂答错也有灵气，也可累计加速三天聚灵。'
          : g.encounter.pendingChoice ? '今日任务奖励已领，请先处理待决机缘，再安排时间获取灵气。'
          : monthDay >= 29 ? '今日任务奖励已领，月末临近；请先准备结算，再安排时间获取灵气。'
          : '今日任务奖励已领，累计加速三天可得一点灵气。'
        firstJourney = { step: 1, total: 4, title: '先积攒灵气', description: qiDescription, action: !g.quizDaily.done ? '前往任务堂' : g.encounter.pendingChoice ? '处理机缘' : '查看时间' }
        firstAction = !g.quizDaily.done ? 'quiz' : g.encounter.pendingChoice ? 'encounter' : 'time'
      } else {
        firstJourney = { step: 1, total: 4, title: '种下第一株灵草', description: '点空田选种，播种不耗行动力。', action: '查看灵田' }
        firstAction = 'field'
      }
    }
  }
  if (!tips.length && !firstJourney && g.realm >= 9 && g.fields.some(f => f.status === 'empty')) {
    const goal = hybridGoal(g)
    if (goal) tips.push({ id: 'field', text: goal, action: '查看灵田' })
  }
  return { firstJourney, firstAction, tips: tips.slice(0, 3) }
}
