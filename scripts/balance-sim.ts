// 平衡模拟器（PRD §14 / §16.9）：多策略 × N 局，统计筑基游戏日/现实日分布、逐月欠缴率、
// 功法达成率、到期词积压与资源曲线；每局记录随机种子保证可复现。
// 运行：npm run sim（默认 500 局）；npm run sim -- --quick（50 局快验）；npm run sim -- --quick 20（快验并指定局数）
import { createInitialState, applyAction, quotaConverted } from '../src/game/engine'
import { accelerationPlan } from '../src/game/meditate'
import { dueWordsForLib } from '../src/game/quiz'
import { syncRealDay } from '../src/game/clock'
import { autofillQuotaPlan, convertRate, seedPrice } from '../src/game/economy'
import { ELIXIRS, FIELD_CAP, GONGFA_COST, HERB_BY_ID, HERBS, QUOTA_TARGET, REDEEM_COST } from '../src/game/constants'
import { createRng } from '../src/game/rng'
import type { GameAction, GameState, HerbId } from '../src/game/types'

const DAY_LIMIT = 365
const SAMPLE_DAYS = [30, 90, 180, 365]

// 模拟现实时钟：固定起点保证可复现（取正午整点，避开凌晨 4 点日切；按整 24h 步进，
// 无夏令时时区下 realDayIndex 恰好逐次 +1，与目标运行环境一致）
const SIM_NOW_START = Date.UTC(2026, 0, 10, 12, 0, 0)
const REAL_DAY_MS = 86_400_000

// 策略定义（PRD §14，行为规则逐条对齐；T49 时间解耦后口径改 session）
interface Strategy {
  key: string
  label: string
  pNew: number
  pReview: number
  pick: 'steady' | 'aggressive' | 'rotate' // 稳健/学习起步只种青灵草；进取选标价最高；轮作青灵草⇄凝露花换茬
  gamesPerSession: number // 每 session 推进 N 个游戏日，session 结束跨 1 次现实日（入定或手动连推）
  alchemy?: boolean // 炼丹策略（DES-LINGZHIJI-ALCHEMY-001 §5）：可炼则炼（高境界优先），对照同节奏基线
  pTrib?: number // 渡劫单题正确率（T83）：修为圆满 pending 即开劫，9 题按此概率二项作答；缺省 0.85，失败下轮重试
}

// 前三档为「连推档」（按实际加速入口）：每 30 游戏日（= 1 个游戏月）为 1 个 session，对齐定额周期。
// session1/2/3 = 每 session 推 1/2/3 个游戏日（每场只领一次测验资源，引擎按现实日锚自动生效）
const STRATEGIES: Strategy[] = [
  { key: 'steady', label: '稳健·月度连推', pNew: 0.8, pReview: 0.95, pick: 'steady', gamesPerSession: 30 },
  { key: 'aggressive', label: '进取·月度连推', pNew: 0.8, pReview: 0.95, pick: 'aggressive', gamesPerSession: 30 },
  { key: 'beginner', label: '学习起步·月度连推', pNew: 0.4, pReview: 0.6, pick: 'steady', gamesPerSession: 30 },
  // session 节奏三档（time-decouple.md §3.2）：经营动作沿用稳健策略，仅节奏不同
  { key: 'daily1', label: 'session·每次 1 游戏日', pNew: 0.8, pReview: 0.95, pick: 'steady', gamesPerSession: 1 },
  { key: 'daily2', label: 'session·每次 2 游戏日', pNew: 0.8, pReview: 0.95, pick: 'steady', gamesPerSession: 2 },
  { key: 'daily3', label: 'session·每次 3 游戏日', pNew: 0.8, pReview: 0.95, pick: 'steady', gamesPerSession: 3 },
  // 轮作对照（farming-depth.md §3.5）：与 daily1 同节奏，仅播种决策改轮作，验证地力/物候机制的增益幅度
  { key: 'daily1-rotate', label: 'session·每次 1·轮作', pNew: 0.8, pReview: 0.95, pick: 'rotate', gamesPerSession: 1 },
  // 炼丹对照（DES-LINGZHIJI-ALCHEMY-001 §5，T65）：与 daily1 同节奏，可炼则炼（高境界优先）；
  // 硬性验收 = 筑基提速 ≤10% 且定额达成率不劣化（对照 daily1）
  { key: 'daily1-alchemy', label: 'session·每次 1·炼丹', pNew: 0.8, pReview: 0.95, pick: 'steady', gamesPerSession: 1, alchemy: true },
  // 渡劫正确率对照（T83）：与 daily1 同节奏，仅 pTrib 不同——验证渡劫失败重试对筑基现实日线的扰动
  { key: 'daily1-trib-p70', label: 'session·每次 1·渡劫70%', pNew: 0.8, pReview: 0.95, pick: 'steady', gamesPerSession: 1, pTrib: 0.7 },
  { key: 'daily1-trib-p95', label: 'session·每次 1·渡劫95%', pNew: 0.8, pReview: 0.95, pick: 'steady', gamesPerSession: 1, pTrib: 0.95 },
]

interface RunResult {
  seed: number
  foundationDay: number | null
  foundationRealDay: number | null // 筑基所需 session 数 = ceil(筑基游戏日 / 每 session 游戏日数)；每 session 跨 1 现实日
  finalRealm: number
  monthsUnpaid: boolean[] // 下标 0 = 第 1 月
  gongfa: number
  studyAt30: { due: number; seen: number } | null
  stonesAt: { day: number; stones: number }[]
  shortageDays: number
  sameDayRecoveryDays: number
  tribAttempts: number // 渡劫失败/回避累计次数（成功不增：总渡劫次数 = attempts + 1）
  tribBest: number // 渡劫最好成绩（击散劫雷数，9=金身）
}

// 库存折算合计（青灵草当量）
const stockConverted = (s: GameState) => HERBS.reduce((a, h) => a + convertRate(h) * s.inventory[h.id], 0)

// 出售多余灵草：按折算值低→高逐株，保持出售后库存折算 ≥ 15（PRD §14 播种前经营）
function sellSurplus(s: GameState, act: (a: GameAction) => { ok: boolean }): void {
  for (const h of [...HERBS].sort((a, b) => convertRate(a) - convertRate(b))) {
    while (s.inventory[h.id] > 0 && stockConverted(s) - convertRate(h) >= QUOTA_TARGET) {
      if (!act({ type: 'SELL_HERB', herb: h.id, count: 1 }).ok) return
    }
  }
}

// 紧急购种链（PRD §14）：无可种种子、无在田作物且买不起青灵草 → 卖最低售价灵草直到能买；无草可售领应急种
function emergencyBuy(s: GameState, act: (a: GameAction) => { ok: boolean }): { shortage: boolean; recovered: boolean } {
  const hasUsableSeed = HERBS.some((h) => s.realm >= h.realm && s.seeds[h.id] > 0)
  const hasCrop = s.fields.some((f) => f.status === 'growing' || f.status === 'mature')
  const cheapest = HERBS.filter((h) => s.realm >= h.realm).sort((a, b) => a.price - b.price)[0]
  if (!cheapest || hasUsableSeed || hasCrop || s.resources.stones >= cheapest.price) return { shortage: false, recovered: false }
  for (const h of [...HERBS].sort((a, b) => convertRate(a) - convertRate(b))) {
    while (s.inventory[h.id] > 0 && s.resources.stones < cheapest.price) {
      if (!act({ type: 'SELL_HERB', herb: h.id, count: 1 }).ok) return { shortage: true, recovered: false }
    }
    if (s.resources.stones >= cheapest.price) break
  }
  if (s.resources.stones >= cheapest.price) {
    act({ type: 'BUY_SEED', herb: cheapest.id })
  } else {
    act({ type: 'EMERGENCY_SEED' })
  }
  return { shortage: true, recovered: HERBS.some((h) => s.realm >= h.realm && s.seeds[h.id] > 0) }
}

// 空田播种（策略选种）；灵气不足时等待后续测验，不预购（PRD §14）
function plantEmptyFields(s: GameState, strat: Strategy, act: (a: GameAction) => { ok: boolean }): void {
  for (const f of s.fields.filter((x) => x.status === 'empty')) {
    const qiOk = (h: HerbId) => s.resources.qi >= HERBS.find((x) => x.id === h)!.qi
    const candidates: HerbId[] = HERBS.filter((h) => s.realm >= h.realm).map((h) => h.id)
    let chosen: HerbId | null = null

    if (strat.pick === 'rotate') {
      // 轮作（farming-depth.md §3.2 对照策略）：上茬青灵草改种凝露花、反之亦然（同为练气可种）；
      // 换不起时退回青灵草（固氮连作不耗地，轮作策略的下限即稳健策略）
      const tryPick = (h: HerbId): HerbId | null => {
        if (s.seeds[h] > 0 && qiOk(h)) return h
        if (s.resources.stones >= seedPrice(s, h) && qiOk(h) && act({ type: 'BUY_SEED', herb: h }).ok) return h
        return null
      }
      const alt: HerbId = f.lastCrop === 'qingling' ? 'ninglu' : f.lastCrop === 'ninglu' ? 'qingling' : 'qingling'
      chosen = (f.lastCrop && tryPick(alt)) ?? tryPick('qingling')
    } else if (strat.pick === 'steady') {
      // 稳健/学习起步：库存青灵草优先，否则买青灵草种（买得起才买）
      if (s.seeds.qingling > 0 && s.resources.qi >= 1) chosen = 'qingling'
      else if (s.resources.stones >= seedPrice(s, 'qingling') && s.resources.qi >= 1) {
        if (act({ type: 'BUY_SEED', herb: 'qingling' }).ok) chosen = 'qingling'
      }
    } else {
      // 进取：库存与买得起的种子里，选当前境界可种、灵气足、标价最高者；同价优先库存
      const inStock = candidates.filter((h) => s.seeds[h] > 0 && qiOk(h))
      const affordable = candidates.filter((h) => s.resources.stones >= seedPrice(s, h) && qiOk(h))
      const pool = [...inStock, ...affordable]
      if (pool.length) {
        pool.sort((a, b) => {
          const pa = inStock.includes(a) ? HERBS.find((x) => x.id === a)!.price + 0.5 : HERBS.find((x) => x.id === a)!.price
          const pb = inStock.includes(b) ? HERBS.find((x) => x.id === b)!.price + 0.5 : HERBS.find((x) => x.id === b)!.price
          return pb - pa
        })
        chosen = pool[0]
        if (!inStock.includes(chosen)) {
          if (!act({ type: 'BUY_SEED', herb: chosen }).ok) chosen = null
        }
      }
    }
    if (chosen) act({ type: 'PLANT', fieldId: f.id, herb: chosen })
  }
}

// 模拟一个游戏日的行动序列（PRD §14 策略共通行为）
function simDay(s: GameState, strat: Strategy, rng: ReturnType<typeof createRng>, act: (a: GameAction) => { ok: boolean }): { shortage: boolean; recovered: boolean } {
  let shortage = false
  let recovered = false
  // 赎回优先
  for (const f of s.fields.filter((x) => x.status === 'confiscated')) {
    if (s.resources.contribution >= REDEEM_COST) act({ type: 'RECLAIM', fieldId: f.id })
  }
  // 每个现实日只做一场功课，避免用额外加练掩盖到期词积压。
  // 按题型分流作答（M2 后 opts 语义随 kind 变化：w2c=释义组、c2w/listen=单词组、spell=拼写输入；
  // 旧写法对 c2w/listen 传 meaning、对 spell 传 undefined 均会 INVALID_TARGET 卡死不推进）
  if (!s.quizDaily.done && act({ type: 'QUIZ_BEGIN' }).ok) {
    act({ type: 'QUIZ_LEARNED' })
    const session = s.quizDaily.session
    if (session) {
      for (let i = 0; i < 10; i++) {
        const q = session.questions[i]
        const correct = rng.next() < (q.from === 'new' ? strat.pNew : strat.pReview)
        let choice: string
        if (q.kind === 'spell') {
          choice = correct ? q.word : `${q.word}x`
        } else if (q.kind === 'w2c') {
          choice = correct ? q.meaning : (q.opts.find((o) => o !== q.meaning) ?? q.opts[0])
        } else {
          choice = correct ? q.word : (q.opts.find((o) => o !== q.word) ?? q.opts[0])
        }
        act({ type: 'QUIZ_ANSWER', choice })
        act({ type: 'QUIZ_NEXT' })
      }
      act({ type: 'QUIZ_CONFIRM' })
    }
  }
  // 按策略先提升功法，再进行当日经营。
  while (s.gongfa < 5 && s.resources.insight >= 100 && s.resources.contribution >= GONGFA_COST[s.gongfa]) {
    if (!act({ type: 'GONGFA_UP' }).ok) break
  }
  // 经营循环：浇灌 > 收获 > （炼丹：先于卖草留料开炉） > 开荒 > 播种（含卖草/应急） > 灌注 > 吐纳
  sellSurplus(s, act)
  let progressed = true
  while (progressed) {
    progressed = false
    if (s.ap >= 1 && !s.wateredToday && s.fields.some((f) => f.status === 'growing')) {
      if (act({ type: 'WATER' }).ok) progressed = true
    }
    for (const f of s.fields.filter((x) => x.status === 'mature')) {
      if (s.ap >= 1 && act({ type: 'HARVEST', fieldId: f.id }).ok) progressed = true
    }
    // 炼丹策略（DES-LINGZHIJI-ALCHEMY-001 §5）：先领取成丹（腾出炉位当日可再开），再按境界从高到低
    // 找第一张可炼丹方开炉；炼后库存折算须仍够定额（理性玩家不拿缴纳储备冒险）。
    // 放在卖草之前：多余产出先炼丹后出售，否则 sellSurplus 把库存压到定额线，炼丹永远无料可开
    if (strat.alchemy) {
      act({ type: 'ALCHEMY_COLLECT' })
      for (const e of [...ELIXIRS].sort((a, b) => b.realm - a.realm)) {
        if (s.alchemy.brewing) break
        const herbsCost = Object.entries(e.herbs).reduce((a, [h, n]) => a + convertRate(HERB_BY_ID[h as HerbId]) * (n ?? 0), 0)
        if (stockConverted(s) - herbsCost < QUOTA_TARGET + 3) continue // 定额 +3 安全边际：产量波动月不因炼丹欠缴
        if (act({ type: 'ALCHEMY_BREW', recipe: e.id }).ok) break
      }
    }
    if (s.ap >= 2 && s.fields.length < FIELD_CAP[s.realm] && !s.fields.some((x) => x.status === 'confiscated')) {
      if (act({ type: 'RECLAIM_LAND' }).ok) progressed = true
    }
    sellSurplus(s, act)
    const emergency = emergencyBuy(s, act)
    shortage ||= emergency.shortage
    recovered ||= emergency.recovered
    const emptyBefore = s.fields.filter((x) => x.status === 'empty').length
    plantEmptyFields(s, strat, act)
    if (s.fields.filter((x) => x.status === 'empty').length < emptyBefore) progressed = true
    if (s.resources.qi >= 1 && s.fields.some((f) => f.status === 'growing')) {
      if (act({ type: 'IRRIGATE' }).ok) progressed = true
    }
    if (s.ap >= 1 && !s.tunaUsedToday) {
      if (act({ type: 'TUNA' }).ok) progressed = true
    }
  }
  const plan = strat.gamesPerSession === 30 ? accelerationPlan(s) : null
  if (plan && s.day + plan.days <= DAY_LIMIT + 1) {
    act({ type: 'MEDITATE', days: plan.days })
    if (s.encounter.pendingChoice) act({ type: 'ENCOUNTER_CHOOSE', option: 0 })
  } else {
    act({ type: 'END_DAY' })
  }
  // 与清点面板使用相同的整数株组合，避免模拟器额外损耗库存。
  if (s.phase === 'quota') {
    const plan = autofillQuotaPlan(s.inventory)
    const pay = quotaConverted(plan) >= QUOTA_TARGET
    act({ type: 'QUOTA_RESOLVE', pay, plan })
  }
  return { shortage, recovered }
}

function runSim(strat: Strategy, seed: number): RunResult {
  const rng = createRng(seed)
  // s 用 let：syncRealDay 返回克隆后的新 state，act 闭包引用变量本身，重赋值后继续可用
  let s = createInitialState((seed ^ 0x9e3779b9) >>> 0, SIM_NOW_START)
  const act = (a: GameAction) => applyAction(s, a)
  const res: RunResult = {
    seed,
    foundationDay: null,
    foundationRealDay: null,
    finalRealm: 0,
    monthsUnpaid: [],
    gongfa: 1,
    studyAt30: null,
    stonesAt: [],
    shortageDays: 0,
    sameDayRecoveryDays: 0,
    tribAttempts: 0,
    tribBest: 0,
  }
  let sampleIdx = 0
  let simNow = SIM_NOW_START
  let gamesSinceSync = 0
  while (s.day <= DAY_LIMIT && s.realm < 9) {
    const playedDay = s.day
    const emergency = simDay(s, strat, rng, act)
    if (s.day <= playedDay) throw new Error(`模拟时间未推进，策略 ${strat.key}，种子 ${seed}，第 ${playedDay} 天`)
    const completedDay = s.day - 1
    const sessionNumber = Math.ceil(completedDay / strat.gamesPerSession)
    if (sessionNumber === 30 && !res.studyAt30) {
      res.studyAt30 = {
        due: dueWordsForLib(s.learning.cards, s.realDay.today, 'cet4').length,
        seen: Object.keys(s.learning.cards).length,
      }
    }
    if (emergency.shortage) res.shortageDays++
    if (emergency.shortage && emergency.recovered) res.sameDayRecoveryDays++
    // 筑基渡劫（T83）：修为圆满 pending 即当日开劫，9 题按 pTrib 二项作答；
    // 失败/回避零损耗，下一次推进结束时再试；月末 quota 相引擎拒开（INVALID_PHASE），顺延到结算后
    if (s.tribulation.status === 'pending' && s.phase === 'day' && act({ type: 'TRIB_START' }).ok) {
      while (s.tribulation.session) {
        const session = s.tribulation.session
        const q = session.questions[session.idx]
        const correct = rng.next() < (strat.pTrib ?? 0.85)
        act({ type: 'TRIB_ANSWER', choice: correct ? q.word : `${q.word}x` })
      }
    }
    if (s.realm >= 9) {
      res.foundationDay = completedDay
      // 筑基发生在第 ceil(游戏日 / 每 session 游戏日数) 个 session（当日在推进中，按整 session 计）
      res.foundationRealDay = sessionNumber
    }
    // session 结束跨 1 现实日（time-decouple.md）：晨露、测验奖励锚重置、连胜漏签检查均由引擎结算，模拟器不重复实现
    gamesSinceSync += s.day - playedDay
    if (gamesSinceSync >= strat.gamesPerSession) {
      simNow += REAL_DAY_MS
      s = syncRealDay(s, simNow).state
      gamesSinceSync = 0
    }
    // 只记录实际完成的采样日；筑基后没有继续模拟，不伪造后续数据。
    while (sampleIdx < SAMPLE_DAYS.length && s.day > SAMPLE_DAYS[sampleIdx]) {
      res.stonesAt.push({ day: SAMPLE_DAYS[sampleIdx], stones: s.resources.stones })
      sampleIdx++
    }
  }
  res.finalRealm = s.realm
  res.gongfa = s.gongfa
  res.tribAttempts = s.tribulation.attempts
  res.tribBest = s.tribulation.best
  for (const entry of s.month.ledger) res.monthsUnpaid[entry.month - 1] = !entry.paid
  return res
}

// ---- 统计与输出 ----
const median = (arr: number[]) => {
  const a = [...arr].sort((x, y) => x - y)
  if (!a.length) return NaN
  const middle = Math.floor(a.length / 2)
  return a.length % 2 ? a[middle] : (a[middle - 1] + a[middle]) / 2
}
const p90 = (arr: number[]) => {
  const a = [...arr].sort((x, y) => x - y)
  return a.length ? a[Math.ceil(a.length * 0.9) - 1] : NaN
}
const fmtPct = (n: number, d: number) => (d === 0 ? '—' : `${((n / d) * 100).toFixed(1)}%`)

function report(strat: Strategy, results: RunResult[]): string {
  const lines: string[] = []
  const done = results.filter((r) => r.foundationDay !== null)
  const days = done.map((r) => r.foundationDay!)
  lines.push(`## ${strat.label}（${strat.key}）`)
  lines.push('')
  lines.push(`- 局数 ${results.length}，突破筑基 ${done.length}（${fmtPct(done.length, results.length)}）`)
  if (days.length) {
    lines.push(`- 筑基天数：中位数 ${median(days)}，P90 ${p90(days)}，最快 ${Math.min(...days)}，最慢 ${Math.max(...days)}`)
    const sessions = done.map((r) => r.foundationRealDay!)
    lines.push(`- 筑基所需 session：中位数 ${median(sessions)}，P90 ${p90(sessions)}（每 session 推 ${strat.gamesPerSession} 游戏日并跨 1 现实日）`)
  }
  const unfinished = results.filter((r) => r.foundationDay === null)
  const realmAvg = unfinished.length ? (unfinished.reduce((a, r) => a + r.finalRealm, 0) / unfinished.length).toFixed(2) : '—'
  lines.push(`- 未达成局：${unfinished.length}（${fmtPct(unfinished.length, results.length)}），终局境界均值 ${realmAvg}（0=练气一层，9=筑基）`)
  // 渡劫统计（T83）：成功局总渡劫次数 = attempts + 1（成功本身不计入 attempts）；金身 = best 9/9
  if (done.length) {
    const tries = done.map((r) => r.tribAttempts + 1)
    const gold = done.filter((r) => r.tribBest === 9).length
    lines.push(`- 渡劫（成功局）：渡劫次数中位数 ${median(tries)}、P90 ${p90(tries)}；金身（9/9）${gold} 局（${fmtPct(gold, done.length)}）`)
  }
  for (const lv of [2, 3, 4, 5]) {
    const n = results.filter((r) => r.gongfa >= lv).length
    lines.push(`- 功法 ≥Lv${lv}：${fmtPct(n, results.length)}`)
  }
  const samples = results.flatMap(r => r.studyAt30 ? [r.studyAt30] : [])
  if (samples.length) lines.push(`- 第 30 现实日功课后（四级库，${samples.length} 局）：仍到期词中位数 ${median(samples.map(x => x.due))}，累计接触词中位数 ${median(samples.map(x => x.seen))}`)
  const shortageRuns = results.filter((r) => r.shortageDays > 0).length
  const shortageDays = results.reduce((sum, r) => sum + r.shortageDays, 0)
  const recoveryDays = results.reduce((sum, r) => sum + r.sameDayRecoveryDays, 0)
  lines.push(`- 资源耗尽：${shortageRuns} 局（${fmtPct(shortageRuns, results.length)}），共 ${shortageDays} 个游戏日；当日恢复可播种种子 ${recoveryDays} 次`)
  lines.push('')
  lines.push('| 月 | 欠缴率 | 完成当月结算局数 |')
  lines.push('|---|---|---|')
  for (let m = 1; m <= 12; m++) {
    const reached = results.filter((r) => r.monthsUnpaid[m - 1] !== undefined)
    const unpaid = reached.filter((r) => r.monthsUnpaid[m - 1]).length
    lines.push(`| ${m} | ${fmtPct(unpaid, reached.length)} | ${reached.length} |`)
  }
  lines.push('')
  lines.push('| 采样日 | 均值灵石 | 参与采样局数 |')
  lines.push('|---|---|---|')
  for (const d of SAMPLE_DAYS) {
    const vals = results.map((r) => r.stonesAt.find((x) => x.day === d)?.stones).filter((v): v is number => v !== undefined)
    const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—'
    lines.push(`| ${d} | ${avg} | ${vals.length} |`)
  }
  lines.push('')
  return lines.join('\n')
}

// ---- session 节奏对照（time-decouple.md §3.2，T49 重校）----
// 汇总各档的筑基游戏日/session 数据，核对「单 session 完整一茬」体验与月定额达成率 ≥95% 目标
function compareSection(strategies: Strategy[], byKey: Map<string, RunResult[]>): string {
  const lines: string[] = ['## session 节奏对照（time-decouple.md §3.2）', '']
  const stat = (key: string) => {
    const rs = byKey.get(key)!
    const done = rs.filter((r) => r.foundationDay !== null)
    return {
      gMed: median(done.map((r) => r.foundationDay!)),
      gP90: p90(done.map((r) => r.foundationDay!)),
      sMed: median(done.map((r) => r.foundationRealDay!)),
      sP90: p90(done.map((r) => r.foundationRealDay!)),
      unpaid: fmtPct(rs.length - done.length, rs.length),
    }
  }
  lines.push('| 策略 | 游戏日/session | 筑基游戏日 中位/P90 | 筑基 session 中位/P90 | 未达成 |')
  lines.push('|---|---|---|---|---|')
  for (const strat of strategies) {
    const m = stat(strat.key)
    const pace = strat.gamesPerSession >= 30 ? `${strat.gamesPerSession}（加速）` : strat.gamesPerSession
    const g = Number.isFinite(m.gMed) ? `${m.gMed} / ${m.gP90}` : '—'
    const s = Number.isFinite(m.sMed) ? `${m.sMed} / ${m.sP90}` : '—'
    lines.push(`| ${strat.label} | ${pace} | ${g} | ${s} | ${m.unpaid} |`)
  }
  lines.push('')
  // 定额达成率（time-decouple.md 验收：≥95%）：全部局全部已结算月的付清占比，按策略汇总
  lines.push('| 策略 | 定额达成率（已结算月付清占比） |')
  lines.push('|---|---|')
  for (const strat of strategies) {
    const rs = byKey.get(strat.key)!
    let reached = 0
    let paid = 0
    for (const r of rs) {
      for (const m of r.monthsUnpaid) {
        if (m !== undefined) {
          reached++
          if (!m) paid++
        }
      }
    }
    lines.push(`| ${strat.label} | ${fmtPct(paid, reached)} |`)
  }
  lines.push('')
  lines.push(`- 月定额达成率目标 ≥95%：见上表；不足时按设计 §3.2 优先调 QUOTA_TARGET 与售价，不动 days 表`)
  lines.push('')
  return lines.join('\n')
}

// ---- 入口 ----
const args = process.argv.slice(2)
const quick = args.includes('--quick')
const numArg = Number(args.find((a) => /^\d+$/.test(a)) ?? 0)
const runs = numArg > 0 ? numArg : quick ? 50 : 500

const sections: string[] = [
  `# 灵植记平衡模拟报告`,
  '',
  `- 局数：${runs}/策略；截止日：${DAY_LIMIT}；策略与规则对齐 PRD §14，session 口径见 time-decouple.md §3.2（T49 时间解耦）`,
  '- 随机种子：第 i 局为 i × 7919，i 从 1 开始；筑基后停止模拟，后续日期不再采样。',
  '- 资源耗尽指没有可种种子和在田作物，且灵石不足以购买可种种子；恢复指出售或应急领种后当日获得可种种子。',
  '- session 口径：daily1/2/3 = 每 session 推进 1/2/3 个游戏日；各档每天一场功课。稳健/进取/学习起步按月加速，使用界面停止规则，机缘选第一项，不能加速时正常日结。每 session 结束跨 1 现实日，由引擎 syncRealDay 结算晨露（灵石 +8 / 心得 +5，属设计内经济）、测验奖励锚重置与连胜漏签。',
  '- 口径提示：T49 后生长期全表 ÷3、地力透支删除（事件率恒 0.3、收获修为不减半）、测验资源每现实日一次；与 T49 前的历史报告不可直接对比。',
  '- 渡劫口径（T83）：修为圆满后 pending 当日开劫，9 题按策略 pTrib（缺省 0.85）二项作答、3 盏心灯容错，失败后下次推进结束时零损耗重试；筑基线含渡劫重试天数。',
  `- 生成时间：${new Date().toISOString()}`,
  '',
]
console.error(`开始模拟：${runs} 局 × ${STRATEGIES.length} 策略 …`)
const resultsByStrategy = new Map<string, RunResult[]>()
for (const strat of STRATEGIES) {
  const results: RunResult[] = []
  for (let i = 0; i < runs; i++) {
    const seed = (i + 1) * 7919
    results.push(runSim(strat, seed))
    if ((i + 1) % 50 === 0) console.error(`  ${strat.label} ${i + 1}/${runs}`)
  }
  resultsByStrategy.set(strat.key, results)
  sections.push(report(strat, results))
  console.error(`${strat.label} 完成`)
}
sections.push(compareSection(STRATEGIES, resultsByStrategy))
const out = sections.join('\n')
console.log(out)
// 报告留档 artifacts（不入库）
import { mkdirSync, writeFileSync } from 'node:fs'
mkdirSync('artifacts/sim', { recursive: true })
const file = `artifacts/sim/report-realday-${Date.now()}${quick ? '-quick' : ''}-${runs}.md`
writeFileSync(file, out, { encoding: 'utf-8', flag: 'wx' })
console.error(`报告已写入 ${file}`)
