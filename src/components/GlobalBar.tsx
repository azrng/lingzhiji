import { useState } from 'react'
import { GONGFA_COST, GONGFA_NAMES } from '../game/constants'
import { emergencyEligible } from '../game/economy'
import { dueCount } from '../game/srs'
import { REASON_TEXT } from './reasonText'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { Btn, Modal } from './ui'

// 全局行动栏（scenes.md §2.1）：跨场景入口，任何场景都可见。
// 点击行为从「开弹层」改为「切场景 + 定位页签」（T71 坊市；T72 图鉴/仓库/炼丹 → 洞府）；
// 灵植堂 / 功法在 T73 入驻藏经阁前暂保持弹层行为，届时改为切场景定位页签。
export default function GlobalBar() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const scene = useUiStore((s) => s.scene)
  const setScene = useUiStore((s) => s.setScene)
  const setQuizOpen = useUiStore((s) => s.setQuizOpen)
  const setCommissionOpen = useUiStore((s) => s.setCommissionOpen)
  const caveTab = useUiStore((s) => s.caveTab)
  const setCaveTab = useUiStore((s) => s.setCaveTab)
  const setChoiceDismissedId = useUiStore((s) => s.setChoiceDismissedId)
  const [gongfaOpen, setGongfaOpen] = useState(false)
  const [failHint, setFailHint] = useState<string | null>(null)

  const canEmergency = emergencyEligible(g)
  // 炼丹炉位徽记（DES-LINGZHIJI-ALCHEMY-001 §3.3）：成丹才亮；炼制中在悬浮提示里报剩余天数
  const brewing = g.alchemy.brewing
  const alchemyDone = brewing !== null && g.day >= brewing.doneDay
  const alchemyRemain = brewing ? Math.max(0, brewing.doneDay - g.day) : 0
  // 入口高亮口径：已在该场景且定位到对应页签时 primary + aria-current（沿坊市入口先例）
  const inCave = (tab: typeof caveTab) => scene === 'cave' && caveTab === tab

  // 带失败提示的行动：reason 转文案短暂显示在栏内
  const tryAct = (run: () => { ok: boolean; reason?: string }) => {
    const r = run()
    setFailHint(r.ok ? null : (r.reason ? REASON_TEXT[r.reason] ?? r.reason : '无法执行'))
    if (!r.ok) setTimeout(() => setFailHint(null), 2500)
  }

  return (
    <section aria-label="全局行动栏" className="bg-gray-50/95 border border-gray-50 rounded-2xl shadow-lg px-3 py-2.5 mb-5 flex items-center gap-2 flex-wrap">
      <Btn className="!min-h-11 !px-4" onClick={() => setQuizOpen(true)} variant={g.quizDaily.done ? 'secondary' : 'primary'}
        title="10 道背词题：合格 +3 灵气 +5 贡献 +8 心得（满分心得再 +4）；资源奖励每个现实日一次，加练只更新复习计划">
        任务堂 {g.quizDaily.done ? '· 今日奖励已领 ✓' : '· 今日可领奖励'}
        {!g.quizDaily.done && dueCount(g.learning.cards, g.realDay.today) > 0 && (
          <span className="ml-2 text-xs bg-warning-50 text-warning-500 border border-warning-200 rounded-full px-2 py-0.5">
            📖 今日到期 {dueCount(g.learning.cards, g.realDay.today)} 词
          </span>
        )}
      </Btn>
      <Btn className="!min-h-11" variant={scene === 'market' ? 'primary' : 'secondary'} aria-current={scene === 'market' ? 'true' : undefined}
        onClick={() => setScene('market')} title="前往坊市场景：买卖种子、灵草与残卷，不消耗行动力">坊市</Btn>
      <Btn className="!min-h-11" variant={inCave('alchemy') ? 'primary' : 'secondary'} aria-current={inCave('alchemy') ? 'true' : undefined}
        onClick={() => { setScene('cave'); setCaveTab('alchemy') }}
        title={alchemyDone ? '丹成可领，前往洞府炼丹坊领取' : brewing ? `炼制中 · ${alchemyRemain} 天后丹成` : '消耗灵草、灵石与灵气炼丹，成丹即服；不消耗行动力'}>
        炼丹
        {alchemyDone && (
          <span className="ml-2 text-xs bg-gold-pale text-gold-ink border border-gold/50 rounded-full px-2 py-0.5">🔥 丹成可领</span>
        )}
      </Btn>
      <Btn className="!min-h-11" variant={inCave('warehouse') ? 'primary' : 'secondary'} aria-current={inCave('warehouse') ? 'true' : undefined}
        onClick={() => { setScene('cave'); setCaveTab('warehouse') }}
        title="前往洞府仓库：查看成品灵草库存与定额储备折算；出售请去坊市">仓库</Btn>
      <Btn className="!min-h-11" variant={inCave('codex') ? 'primary' : 'secondary'} aria-current={inCave('codex') ? 'true' : undefined}
        onClick={() => { setScene('cave'); setCaveTab('codex') }}
        title="前往洞府图鉴：灵植收集进度、灵草详情与变异记录（只读）">图鉴</Btn>
      <Btn className="!min-h-11" variant="secondary" onClick={() => setCommissionOpen(true)}
        title="灵植堂委托：交付灵草换奖励，不消耗行动力；每月最多接取 1 份">灵植堂</Btn>
      <Btn className="!min-h-11" variant="secondary" onClick={() => setGongfaOpen(true)} title="查看功法加成；攒足心得与贡献可进阶">
        功法 Lv{g.gongfa}
      </Btn>
      {g.encounter.pendingChoice && <Btn className="!min-h-11" variant="gold" onClick={() => setChoiceDismissedId(null)}>处理待决机缘</Btn>}
      {canEmergency && (
        <Btn className="!min-h-11" variant="gold" onClick={() => tryAct(() => act({ type: 'EMERGENCY_SEED' }))}
          title="山穷水尽的救助：库存清空且无种可播时，领 1 枚青灵草种子">应急领种</Btn>
      )}
      {failHint && <span className="text-xs text-warning-500">{failHint}</span>}
      {gongfaOpen && <GongfaModal onClose={() => setGongfaOpen(false)} />}
    </section>
  )
}

// 功法进阶：心得 + 贡献双消耗（quiz.md §3.5）
function GongfaModal({ onClose }: { onClose: () => void }) {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const next = g.gongfa + 1
  const maxed = g.gongfa >= 5
  const cost = GONGFA_COST[g.gongfa]
  const effect = ['', '', '所有灵草生长期永久 −1 天', '收获 +15%（向上取整）', '测验合格时灵气 +1', '灌注效果 +1 天（1 灵气 = +2 天）'][next]
  const ok = !maxed && g.resources.insight >= 100 && g.resources.contribution >= cost
  return (
    <Modal title="功法进阶" onClose={onClose}>
      <div className="text-sm text-gray-700 space-y-2">
        <p>当前：<b>Lv{g.gongfa}</b>（Lv3 {GONGFA_NAMES[3]} · Lv4 {GONGFA_NAMES[4]} · Lv5 {GONGFA_NAMES[5]}）</p>
        {maxed ? <p>功法已修至最高等级。</p> : <p>下一级：<b>Lv{next}</b> —— {effect}</p>}
        {!maxed && <p className="text-xs text-gray-500">消耗：心得 100{cost ? ` + 贡献 ${cost}` : ''}；心得余额保留</p>}
        {!maxed && <div className="flex gap-4 text-xs text-gray-500">
          <span>心得 {g.resources.insight}/100</span>
          <span className={g.resources.contribution < cost ? 'text-error-400' : ''}>贡献 {g.resources.contribution}/{cost}</span>
        </div>}
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <Btn variant="secondary" onClick={onClose}>关闭</Btn>
        {!maxed && <Btn disabled={!ok} onClick={() => { act({ type: 'GONGFA_UP' }); onClose() }}>进阶</Btn>}
      </div>
      {!ok && !maxed && <p className="text-xs text-error-400 mt-2">心得或贡献不足，完成任务堂可获得心得与贡献。</p>}
    </Modal>
  )
}
