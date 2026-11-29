import { useEffect, useRef, useState } from 'react'
import { installSfxClick, setBgmScene } from './audio'
import TopBar from './components/TopBar'
import FieldGrid from './components/FieldGrid'
import ActionPanel from './components/ActionPanel'
import GlobalBar from './components/GlobalBar'
import SceneNav from './components/SceneNav'
import SceneFrame from './components/SceneFrame'
import MarketContent from './components/MarketContent'
import QuotaPanel from './components/QuotaPanel'
import DayLog from './components/DayLog'
import QuizModal from './components/QuizModal'
import MilestoneScreen from './components/MilestoneScreen'
import SettingsModal from './components/SettingsModal'
import MeditateModal from './components/MeditateModal'
import CommissionModal from './components/CommissionModal'
import WarehouseModal from './components/WarehouseModal'
import CodexModal from './components/CodexModal'
import AlchemyModal from './components/AlchemyModal'
import EncounterChoiceModal from './components/EncounterChoiceModal'
import BreakthroughFlash from './components/BreakthroughFlash'
import DebugPanel from './components/DebugPanel'
import StartScreen from './screens/StartScreen'
import Tutorial from './components/Tutorial'
import { EventToasts, TabBanner } from './components/EventToast'
import { useGameStore } from './stores/useGameStore'
import { useUiStore } from './stores/useUiStore'
import { HERBS, QUOTA_TARGET, seasonOf } from './game/constants'
import { convertRate, monthOf } from './game/economy'

export default function App() {
  const started = useGameStore((s) => s.started)
  // 全局 UI 点击音与音频手势解锁（audio-impl.md §3.4），整页只装一次
  useEffect(() => {
    installSfxClick()
  }, [])
  return started ? <GameScreen /> : <StartScreen />
}

function GameScreen() {
  const game = useGameStore((s) => s.game)
  const phase = game.phase
  const milestonePending = game.realm >= 9 && !game.milestoneShown
  const tutorialDone = game.tutorialDone
  const saveError = useGameStore((s) => s.saveError)
  const setTutorialStep = useUiStore((s) => s.setTutorialStep)
  const pushToasts = useUiStore((s) => s.pushToasts)
  const scene = useUiStore((s) => s.scene)
  const quizOpen = useUiStore((s) => s.quizOpen)
  const settingsOpen = useUiStore((s) => s.settingsOpen)
  const commissionOpen = useUiStore((s) => s.commissionOpen)
  const warehouseOpen = useUiStore((s) => s.warehouseOpen)
  const codexOpen = useUiStore((s) => s.codexOpen)
  const alchemyOpen = useUiStore((s) => s.alchemyOpen)
  const choiceDismissedId = useUiStore((s) => s.choiceDismissedId)
  const tutorialStep = useUiStore((s) => s.tutorialStep)
  const meditateOpen = useUiStore((s) => s.meditateOpen)
  const [secondsLeft, setSecondsLeft] = useState(60)
  // 是否有弹窗开着 / 是否离开灵田：计时因此冻结，顶栏据此显示暂停提示（否则冻结的倒计时看起来像还在走）
  const [modalBlocking, setModalBlocking] = useState(false)
  const [scenePause, setScenePause] = useState(false)

  // 只计算前台可操作的时间；弹窗、非灵田场景和切换标签期间不补算，避免玩家错过日结或月末准备。
  // 已「暂且搁下」的待决机缘同样暂停（挂起态不清除会一直挡加速时光，此处口径保持一致），
  // 玩家经「处理待决机缘」结清后恢复走时。
  useEffect(() => {
    let remaining = 60_000
    let last = performance.now()
    setSecondsLeft(60)
    const resetClock = () => { last = performance.now() }
    document.addEventListener('visibilitychange', resetClock)
    const timer = window.setInterval(() => {
      const now = performance.now()
      const elapsed = now - last
      last = now
      const state = useGameStore.getState()
      const ui = useUiStore.getState()
      // 弹窗判定只在这里查一次：暂停计时与顶栏提示共用，保证提示与实际暂停原因一致
      const modalOpen = !!document.querySelector('[data-game-modal]')
      const awayFromField = ui.scene !== 'field' && state.game.phase === 'day'
      setModalBlocking(modalOpen)
      setScenePause(awayFromField)
      if (document.hidden || modalOpen || awayFromField || !state.game.tutorialDone ||
          state.game.phase !== 'day' || state.tabBanner || state.saveError || ui.flash || ui.timePaused ||
          state.game.encounter.pendingChoice) return
      remaining -= Math.min(elapsed, 1000)
      if (remaining <= 0) {
        remaining = 60_000
        state.act({ type: 'END_DAY' })
      }
      setSecondsLeft(Math.ceil(remaining / 1000))
    }, 250)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', resetClock)
    }
  }, [game.day])

  // 日志差量 → toast：dispatch 更新 game 后，与上次快照比对新增条目
  const lastLogRef = useRef<string[] | null>(null)
  useEffect(() => {
    const current = game.log.map((entry) => JSON.stringify(entry))
    const previous = lastLogRef.current
    lastLogRef.current = current
    // 首次渲染只建立基线；日志满 50 条后，长度不变也要识别新增条目。
    if (previous === null) return
    let overlap = Math.min(previous.length, current.length)
    while (overlap > 0 && !current.slice(current.length - overlap).every((entry, index) => entry === previous[index])) {
      overlap -= 1
    }
    if (overlap === 0 && previous.length > 0) {
      // 重置或导入的日志与旧日志无交集，不把历史记录当作新提示。
      return
    }
    const fresh = game.log.slice(0, current.length - overlap).reverse()
    if (fresh.length) pushToasts(fresh)
  }, [game.log, pushToasts])

  // 新档未完成引导时展示 3 步引导
  useEffect(() => {
    if (!tutorialDone) setTutorialStep(1)
  }, [tutorialDone, setTutorialStep])

  // 主界面 BGM = 灵田曲（audio-impl.md §3.3）；挂载时用户已从开始页点击进入，手势解锁已成立
  useEffect(() => {
    setBgmScene('field')
    return () => setBgmScene(null)
  }, [])

  // 场景主体（scenes.md §2.2）：quota 强制大殿（阻塞语义不变，页签同被禁用）；
  // 洞府 / 藏经阁 T72 / T73 入驻前先立画框占位
  const effectiveScene = phase === 'quota' ? 'hall' : scene
  const sceneBody = effectiveScene === 'field' ? (
    <><FieldGrid /><ActionPanel /></>
  ) : effectiveScene === 'market' ? (
    <SceneFrame id="market" label="坊市" sub="灵物往来：种子与灵草，在这里各得其所。">
      <MarketContent />
    </SceneFrame>
  ) : effectiveScene === 'hall' ? (
    <SceneFrame id="hall" label="宗门大殿" sub="执事在此核对每月定额">
      {phase === 'quota' ? <QuotaPanel /> : <HallSummary />}
    </SceneFrame>
  ) : effectiveScene === 'library' ? (
    <SceneFrame id="library" label="藏经阁" sub="功课与委托之所">
      <ScenePlaceholder note="委托与功法将在此入驻（T73）；任务堂入口暂在上方全局行动栏。" />
    </SceneFrame>
  ) : (
    <SceneFrame id="cave" label="洞府" sub="修炼与收藏之所">
      <ScenePlaceholder note="图鉴 / 仓库 / 炼丹坊将在此入驻（T72）。" />
    </SceneFrame>
  )

  return (
    // data-season 驱动 theme.css 物候三季底图切换（roadmap-assets.md #23，T78）；seasonOf 自带跨年取模
    <div className="game-world min-h-screen px-4 py-5 sm:px-6 lg:px-10 lg:py-7" data-season={seasonOf(monthOf(game.day))}>
      <div className="relative mx-auto max-w-[1440px]">
        <TopBar secondsLeft={secondsLeft} modalBlocking={modalBlocking} scenePause={scenePause} />
        {/* 提示列紧跟顶栏挂载：占位零高度不占布局，提示从顶栏下沿开始排，不压顶栏右侧操作区 */}
        <EventToasts />
        <SceneNav />
        <GlobalBar />
        <div className="flex gap-5 flex-col lg:flex-row items-stretch">
          <main className="flex-1 flex flex-col gap-5 min-w-0">{sceneBody}</main>
          <DayLog />
        </div>
      </div>

      {/* 弹层：全屏层（任务堂）独占；坊市已场景化（T71），月末定额在大殿面板结算 */}
      {phase !== 'quota' && quizOpen && <QuizModal />}
      {phase !== 'quota' && settingsOpen && <SettingsModal />}
      {phase !== 'quota' && commissionOpen && <CommissionModal />}
      {phase !== 'quota' && warehouseOpen && <WarehouseModal />}
      {phase !== 'quota' && codexOpen && <CodexModal />}
      {phase !== 'quota' && alchemyOpen && <AlchemyModal />}
      {/* 入定挂起抉择卡（v10）：day 相自动弹出、z-60 模态；quota 相不弹（定额优先）；入定出关面板打开时延迟弹出
         （T66 走查：先让玩家看清出关摘要，回到灵田后卡再弹）；「搁下」按 id 记忆不重复打扰 */}
      {phase !== 'quota' && !meditateOpen && game.encounter.pendingChoice !== null && choiceDismissedId !== game.encounter.pendingChoice && <EncounterChoiceModal />}
      {phase !== 'quota' && meditateOpen && <MeditateModal />}
      {milestonePending && <MilestoneScreen />}
      {tutorialStep > 0 && phase !== 'quota' && <Tutorial />}
      {saveError && (
        <div className="fixed bottom-4 right-4 z-[60] bg-warning-50 border border-warning-200 text-warning-500 text-xs rounded-lg px-3 py-2 shadow-lg">
          {saveError}
        </div>
      )}
      <BreakthroughFlash />
      <TabBanner />
      <DebugPanel />
    </div>
  )
}

// 大殿平时态（scenes.md §2.2）：定额储备摘要与月末流程说明；结算面板只在 quota 相渲染
function HallSummary() {
  const g = useGameStore((s) => s.game)
  const owned = HERBS.reduce((a, h) => a + convertRate(h) * g.inventory[h.id], 0)
  return (
    <div className="bg-gray-50/95 border border-gray-200 rounded-2xl shadow-lg px-5 py-4 text-sm text-gray-700 space-y-2">
      <p>宗门定额储备：<b className={owned >= QUOTA_TARGET ? 'text-success-500' : 'text-warning-500'}>{owned}</b> / {QUOTA_TARGET} 株当量{owned >= QUOTA_TARGET ? ' · 足额 ✓' : ''}</p>
      <p className="text-xs text-gray-500">每月末（第 30 天）执事在此清点：缴足贡献 +10；不足则贡献 −20、灵石 −10，连续两月欠缴收回 1 块灵田（可花 100 贡献赎回）。折算口径同洞府仓库页。</p>
    </div>
  )
}

// T72 / T73 入驻前的场景占位（沉淀型原型确认项之一）
function ScenePlaceholder({ note }: { note: string }) {
  return (
    <div className="bg-gray-50/95 border border-gray-200 rounded-2xl shadow-lg px-5 py-6 text-sm text-gray-600">
      {note}
    </div>
  )
}
