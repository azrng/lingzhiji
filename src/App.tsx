import { useEffect, useRef, useState } from 'react'
import { installSfxClick, setBgmScene } from './audio'
import TopBar from './components/TopBar'
import FieldGrid from './components/FieldGrid'
import ActionPanel from './components/ActionPanel'
import DayLog from './components/DayLog'
import QuizModal from './components/QuizModal'
import MarketPanel from './components/MarketPanel'
import QuotaModal from './components/QuotaModal'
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
import { seasonOf } from './game/constants'
import { monthOf } from './game/economy'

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
  const quizOpen = useUiStore((s) => s.quizOpen)
  const marketOpen = useUiStore((s) => s.marketOpen)
  const settingsOpen = useUiStore((s) => s.settingsOpen)
  const commissionOpen = useUiStore((s) => s.commissionOpen)
  const warehouseOpen = useUiStore((s) => s.warehouseOpen)
  const codexOpen = useUiStore((s) => s.codexOpen)
  const alchemyOpen = useUiStore((s) => s.alchemyOpen)
  const choiceDismissedId = useUiStore((s) => s.choiceDismissedId)
  const tutorialStep = useUiStore((s) => s.tutorialStep)
  const meditateOpen = useUiStore((s) => s.meditateOpen)
  const [secondsLeft, setSecondsLeft] = useState(60)
  // 是否有弹窗开着：计时因此冻结，顶栏据此显示暂停提示（否则冻结的倒计时看起来像还在走）
  const [modalBlocking, setModalBlocking] = useState(false)

  // 只计算前台可操作的时间；弹窗和切换标签期间不补算，避免玩家错过日结或月末准备。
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
      setModalBlocking(modalOpen)
      if (document.hidden || modalOpen || !state.game.tutorialDone ||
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

  return (
    // data-season 驱动 theme.css 物候三季底图切换（roadmap-assets.md #23，T78）；seasonOf 自带跨年取模
    <div className="game-world min-h-screen px-4 py-5 sm:px-6 lg:px-10 lg:py-7" data-season={seasonOf(monthOf(game.day))}>
      <div className="relative mx-auto max-w-[1440px]">
        <TopBar secondsLeft={secondsLeft} modalBlocking={modalBlocking} />
        {/* 提示列紧跟顶栏挂载：占位零高度不占布局，提示从顶栏下沿开始排，不压顶栏右侧操作区 */}
        <EventToasts />
        <div className="flex gap-5 flex-col lg:flex-row items-stretch">
          <main className="flex-1 flex flex-col gap-5 min-w-0">
            <FieldGrid />
            <ActionPanel />
          </main>
          <DayLog />
        </div>
      </div>

      {/* 弹层：全屏层（任务堂）独占；月末定额强制置顶，不可关闭 */}
      {phase === 'quota' && <QuotaModal />}
      {phase !== 'quota' && quizOpen && <QuizModal />}
      {phase !== 'quota' && marketOpen && <MarketPanel />}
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
