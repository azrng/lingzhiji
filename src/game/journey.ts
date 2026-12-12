import { commissionGaps, harvestAdvice, fairCropHint, offerPreview, offerText, offerRewardText } from './commissions'
import { wateringAdvice } from './fieldCare'
import { dailyRewardClaimed } from './clock'
import { HERB_BY_ID, HERBS, HYBRIDS, MEDITATE_QI_EVERY, QUOTA_TARGET, REDEEM_COST } from './constants'
import { dayInMonth, emergencyEligible, quotaConverted, seedPrice } from './economy'
import { firstMutationRemaining, mutationStories, neighborFields, plantingQi, seasonalMutation } from './farming'
import { FAIR_IDS, fairDetails, letterDetails, letterFunding, letterOffer, REPLY_TOTAL } from './storyLetters'
import { quotaReminder } from './quotaAdvice'
import { meditationQi } from './progression'
import type { GameState } from './types'

export interface JourneyTip { id: string; text: string; action: string }
export interface FirstJourney { step: number; total: number; title: string; description: string; action: string }

// 灵田被收回后，剩余田号可能互不相邻。只在确实需要相融时提示赎回。
function missingPairTip(g: GameState): string | null {
  const usable = g.fields.filter(f => f.status !== 'confiscated')
  if (usable.some(f => neighborFields(usable, f.id).length)) return null
  const locked = g.fields.find(f => f.status === 'confiscated' && neighborFields(usable, f.id).length)
  if (!locked) return null
  const short = REDEEM_COST - g.resources.contribution
  return short > 0
    ? `相融需要相邻灵田。赎回 ${locked.id} 号田还差 ${short} 贡献，可做功课或缴足定额积攒。`
    : `花 ${REDEEM_COST} 贡献赎回 ${locked.id} 号田，就有相邻灵田可用于相融。`
}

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
  const blocked = missingPairTip(g)
  if (blocked) return blocked
  const [a, b] = pair.parents
  if (g.fields.some(f => f.herb === a && g.fields.some(n => n.herb === b && Math.abs(n.id - f.id) === 1))) {
    return `${progress}等${HERB_BY_ID[a].name}与${HERB_BY_ID[b].name}都成熟后，收一株即可相融。`
  }
  return `${progress}试着把${HERB_BY_ID[a].name}与${HERB_BY_ID[b].name}种在编号相连的田里。`
}

// 杂交草全部收过后，优先看本季可以培育的品种。同等条件先补齐差一株的故事。
function mutationGoal(g: GameState): JourneyTip | null {
  if (HYBRIDS.some(h => !g.codex[h.id].harvested)) return null
  const missing = HERBS.filter(h => !g.codex[h.id].mutants)
  const lastInStory = new Map(mutationStories(g).filter(item => item.missing.length === 1)
    .map(item => [item.missing[0], `收获异株后可读《${item.title}》。`]))
  const candidates = missing.filter(h => !g.fields.some(f => f.herb === h.id))
    .sort((a, b) => Number(lastInStory.has(b.id)) - Number(lastInStory.has(a.id)) || g.codex[b.id].harvested - g.codex[a.id].harvested)
  const progress = `异株已收集 ${HERBS.length - missing.length}/${HERBS.length}。`
  for (const herb of candidates) {
    if (plantingQi(g, herb.id) > g.resources.qi) continue
    const buy = !g.seeds[herb.id]
    if (buy && (herb.hybrid || g.resources.stones < seedPrice(g, herb.id))) continue
    const field = g.fields.find(f => seasonalMutation(g, f, herb.id))
    if (field) {
      const cost = buy ? `花 ${seedPrice(g, herb.id)} 灵石买种，` : ''
      return { id: 'field', text: `${progress}${cost}在 ${field.id} 号肥沃田种下${herb.name}，这茬必出变异。${lastInStory.get(herb.id) ?? ''}`, action: '查看灵田' }
    }
  }
  const next = candidates.find(h => g.seeds[h.id]) ?? candidates[0]
  if (!next) return null
  const hybrid = HYBRIDS.find(h => h.id === next.id)
  if (!g.seeds[next.id] && hybrid) {
    const parents = hybrid.parents.map(id => HERB_BY_ID[id].name).join('与')
    return { id: 'field', text: missingPairTip(g) ?? `${progress}让${parents}相融，再培育${next.name}的变异株。${lastInStory.get(next.id) ?? ''}`, action: '查看灵田' }
  }
  const text = `${progress}${next.name}再收至多 ${firstMutationRemaining(g.codex[next.id])} 株必出首次变异。${lastInStory.get(next.id) ?? ''}`
  if (g.seeds[next.id]) return { id: 'field', text, action: '查看灵田' }
  return { id: 'market', text: text + `种价 ${seedPrice(g, next.id)} 灵石。`, action: '前往坊市' }
}

// 两种花都缺时，先取现成的种或补齐单株。没有相邻空位时，优先看已经配好的那组。
function plantingHint(g: GameState, gaps: ReturnType<typeof commissionGaps>) {
  const sow = gaps.find(gap => gap.missing > gap.expected && gap.seeds && HERB_BY_ID[gap.herb].hybrid)
  const next = gaps.find(gap => gap.source?.kind === 'paired' && !gap.source.days && g.ap)
    ?? gaps.find(gap => gap.source?.kind === 'complete' && !gap.source.alternative)
    ?? (g.fields.some(f => f.status === 'empty') ? sow : null)
    ?? gaps.find(gap => gap.source?.kind === 'start' && gap.source.plots.length)
    ?? gaps.find(gap => gap.source?.kind === 'paired')
    ?? sow
    ?? gaps.find(gap => gap.source)
  if (!next) return ''
  const { herb, source, hint } = next
  const name = HERB_BY_ID[herb].name
  if (!source) {
    const qiGap = plantingQi(g, herb) - g.resources.qi
    const when = qiGap > 0 ? `播种还缺 ${qiGap} 灵气` : g.fields.some(f => f.status === 'empty') ? '可在空田播种' : '等有空田再播种'
    return `已有${name}种子 ${next.seeds} 粒，${when}。`
  }
  if (source.kind === 'start') {
    return missingPairTip(g) ?? (source.plots.length ? `让${source.names}在相邻灵田相融取种。` : `${hint}。`)
  }
  return `${gaps.length > 1 ? name + ' · ' : ''}${hint}。`
}

function commissionTip(g: GameState, gaps: ReturnType<typeof commissionGaps>): JourneyTip | null {
  const { active, offers, acceptedThisMonth } = g.commissions
  if (active) {
    const letter = letterDetails(g, active)
    const fair = fairDetails(g, active)
    const detail = gaps.map(({ herb, missing, expected }) =>
      `${HERB_BY_ID[herb].name} ${missing} 株${expected ? `（田中预计 ${expected} 株）` : ''}`).join('、')
    if (detail) return { id: 'commission', text: `委托还差${detail}。${plantingHint(g, gaps)}`, action: '查看委托' }
    if (fair?.missing) {
      return { id: 'commission', text: `「${fair.title}」的花已备齐，举办还差 ${fair.missing}。${fairCropHint(g) || fair.funding}`, action: '查看委托' }
    }
    if (letter?.missing) {
      const hint = letterFunding(g)?.hint || '可在委托页补买残卷。'
      const study = letter.missingInsight ? '也可做功课或炼凝神丹攒心得。' : ''
      return { id: 'commission', text: `${letter.sender}的灵植已备齐，另差 ${letter.missing}。${hint}${study}`, action: '查看委托' }
    }
    const after = offerPreview(g, active).after
    const advice = after !== null && after < QUOTA_TARGET ? `交付后定额还差 ${QUOTA_TARGET - after} 当量，可跨月交付。` : '可以交付。'
    return { id: 'commission', text: `委托材料已备齐，${advice}`, action: '查看委托' }
  }
  if (acceptedThisMonth) return null
  const letter = letterOffer(g)
  if (letter && g.storyReplies.length < REPLY_TOTAL) {
    const details = letterDetails(g, letter)!
    return { id: 'commission', text: `${details.sender}来信求${offerText(letter)}，可跨月准备。回信 ${g.storyReplies.length}/${REPLY_TOTAL}。`, action: '查看来信' }
  }
  if (g.storyReplies.length === REPLY_TOTAL && g.storyFairs.length < FAIR_IDS.length) {
    return { id: 'commission', text: `十封回信已收齐，可选两种杂交草筹办花会。花会小记 ${g.storyFairs.length}/${FAIR_IDS.length}。`, action: '查看花会' }
  }
  // 闲时提示能用现货完成的委托，优先选留得住定额的那一份。
  const ready = offers.flatMap(offer => {
    const { after } = offerPreview(g, offer)
    return after === null ? [] : [{ offer, after }]
  })
  const pick = ready.find(item => item.after >= QUOTA_TARGET) ?? ready[0]
  if (!pick) return null
  const { after } = pick
  const risk = after < QUOTA_TARGET ? `交付后定额还差 ${QUOTA_TARGET - after} 当量。` : '交付后仍够缴定额。'
  return { id: 'commission', text: `现有${offerText(pick.offer)}可换${offerRewardText(g, pick.offer)}。${risk}`, action: '查看委托' }
}

// 提示只读取已有状态，库存和定额口径与大殿、委托界面保持一致。
export function journeyGuidance(g: GameState, today = g.realDay.today): { firstJourney: FirstJourney | null; firstAction: string; tips: JourneyTip[] } {
  const tips: JourneyTip[] = []
  if (g.encounter.pendingChoice) tips.push({ id: 'encounter', text: '有一份机缘等待抉择，处理后时间继续流转。', action: '处理机缘' })
  const gaps = commissionGaps(g)
  const { ready, waiting, paired, kept, collect } = harvestAdvice(g, gaps)
  const reminder = quotaReminder(g)
  const waitingText = waiting.length ? `${waiting.join('、')} 号田${reminder ? '已熟，邻株成熟后可相融' : '请等邻株成熟再收'}` : ''
  const ordinary = collect.filter(id => !paired.includes(id))
  const readyText = [
    paired.length && `${paired.join('、')} 号田可相融`,
    ordinary.length && (waiting.length || paired.length || kept.length ? `${ordinary.join('、')} 号田已成熟` : `${ordinary.length} 块灵田已成熟`),
  ].filter(Boolean).join('，')
  if (ready.length || waiting.length) {
    const pickup = readyText && readyText + (g.ap ? '，等待收获' : '，行动力恢复后可收获')
    const held = kept.length ? `${kept.join('、')} 号田已熟，可留作委托相融` : ''
    tips.push({ id: 'mature', text: [pickup, held, waitingText].filter(Boolean).join('。') + '。', action: '查看灵田' })
  }
  const monthDay = dayInMonth(g.day)
  const quota = quotaConverted(g.inventory)
  if (reminder) tips.push({ id: 'quota', text: reminder, action: '查看定额' })

  let firstJourney: FirstJourney | null = null
  let firstAction = ''
  if (g.tutorialDone && !g.firstJourney.dismissed) {
    if (g.firstJourney.harvested) {
      firstJourney = { step: 4, total: 4, title: '为收成安排去处', description: `仓库已备 ${quota}/${QUOTA_TARGET} 当量，${quota < QUOTA_TARGET ? '继续种植可补足定额。' : '多余收成可去坊市出售。'}`, action: '知道了' }
      firstAction = 'finish'
    } else if (collect.length) {
      firstJourney = { step: 3, total: 4, title: '收获成熟的灵草', description: g.ap > 0 ? `可收获 ${collect.join('、')} 号田。` : '灵草已成熟，行动力不足；进入次日后再收获。', action: g.ap > 0 ? '查看灵田' : '查看时间' }
      firstAction = g.ap > 0 ? 'field' : 'time'
    } else if (kept.length) {
      firstJourney = { step: 3, total: 4, title: '为相融留一株', description: `${kept.join('、')} 号田已熟，可先在邻田补种委托所需的灵植。`, action: '查看灵田' }
      firstAction = 'field'
    } else if (waiting.length) {
      firstJourney = { step: 3, total: 4, title: '等候灵植相融', description: '两株都成熟时，收获其中一株可得杂交种。', action: '查看时间' }
      firstAction = 'time'
    } else if (g.fields.some((field) => field.status === 'growing')) {
      const care = wateringAdvice(g)
      const water = g.wateredToday ? '今日已浇灌。' : care.note ? `${care.note}。` : g.ap ? '浇灌可防减产。' : ''
      const timing = g.encounter.pendingChoice ? '处理机缘后时间继续。'
        : monthDay >= 29 ? (g.resources.qi ? '月末将近，可用灵气灌注催长。' : '月末将近，未熟的灵植可留到下月。') : '加速时光期间免缺水。'
      firstJourney = { step: 2, total: 4, title: '等待灵草成熟', description: water + timing, action: '查看时间' }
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
      } else if (!usable.some((herb) => plantingQi(g, herb.id) <= g.resources.qi)) {
        const rewarded = dailyRewardClaimed(g, today)
        const qiDescription = !rewarded ? '去任务堂完成功课，即使未合格也能获得灵气。'
          : g.encounter.pendingChoice ? '今日任务奖励已领，请先处理待决机缘，再安排时间获取灵气。'
          : monthDay >= 29 ? '今日任务奖励已领，月末临近；请先准备结算，再安排时间获取灵气。'
          : `今日任务奖励已领，再累计加速 ${MEDITATE_QI_EVERY - g.meditationDays} 天可得 ${meditationQi(g)} 点灵气。`
        firstJourney = { step: 1, total: 4, title: '先积攒灵气', description: qiDescription, action: !rewarded ? '前往任务堂' : g.encounter.pendingChoice ? '处理机缘' : '查看时间' }
        firstAction = !rewarded ? 'quiz' : g.encounter.pendingChoice ? 'encounter' : 'time'
      } else {
        firstJourney = { step: 1, total: 4, title: '种下第一株灵草', description: '点空田选种，播种不耗行动力。', action: '查看灵田' }
        firstAction = 'field'
      }
    }
  }
  const idle = !tips.length && !firstJourney
  if (g.commissions.active || idle) {
    const tip = commissionTip(g, gaps)
    if (tip) tips.push(tip)
  }
  if (idle && !g.commissions.active && g.realm >= 9 && g.fields.some(f => f.status === 'empty')) {
    const hybrid = hybridGoal(g)
    const goal = hybrid ? { id: 'field', text: hybrid, action: '查看灵田' } : mutationGoal(g)
    if (goal) tips.push(goal)
  }
  return { firstJourney, firstAction, tips: tips.slice(0, 3) }
}
