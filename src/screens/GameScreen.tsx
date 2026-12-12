import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { setBgmScene } from '../audio'
import TopBar from '../components/TopBar'
import FieldGrid from '../components/FieldGrid'
import ActionPanel from '../components/ActionPanel'
import SceneNav from '../components/SceneNav'
import SceneFrame from '../components/SceneFrame'
import MarketContent from '../components/MarketContent'
import QuotaPanel from '../components/QuotaPanel'
import DayLog from '../components/DayLog'
import QuizModal from '../components/QuizModal'
import MilestoneScreen from '../components/MilestoneScreen'
import TribulationScreen from '../components/TribulationScreen'
import SettingsModal from '../components/SettingsModal'
import MeditateModal from '../components/MeditateModal'
import CaveScene from '../components/CaveScene'
import LibraryScene from '../components/LibraryScene'
import EncounterChoiceModal from '../components/EncounterChoiceModal'
import BreakthroughFlash from '../components/BreakthroughFlash'
import DebugPanel from '../components/DebugPanel'
import Tutorial from '../components/Tutorial'
import JourneyPanel from '../components/JourneyPanel'
import { EventToasts } from '../components/EventToast'
import SaveConflictDialog from '../components/SaveConflictDialog'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { currentRealDay } from '../game/clock'
import { QUOTA_FAIL_CONTRIBUTION, QUOTA_FAIL_STONES, QUOTA_TARGET, REDEEM_COST, seasonOf } from '../game/constants'
import { monthOf, quotaStock } from '../game/economy'

export { useGameStore }

export default function GameScreen() {
  const game = useGameStore((s) => s.game)
  const loadRevision = useGameStore((s) => s.loadRevision)
  const phase = game.phase
  const milestonePending = game.realm >= 9 && !game.milestoneShown
  const tutorialDone = game.tutorialDone
  const saveError = useGameStore((s) => s.saveError)
  const saveConflict = useGameStore((s) => s.saveConflict)
  const setTutorialStep = useUiStore((s) => s.setTutorialStep)
  const pushToasts = useUiStore((s) => s.pushToasts)
  const scene = useUiStore((s) => s.scene)
  const quizOpen = useUiStore((s) => s.quizOpen)
  const settingsOpen = useUiStore((s) => s.settingsOpen)
  const choiceDismissedId = useUiStore((s) => s.choiceDismissedId)
  const tutorialStep = useUiStore((s) => s.tutorialStep)
  const meditateOpen = useUiStore((s) => s.meditateOpen)
  const tribScreen = useUiStore((s) => s.tribScreen)
  const setTribScreen = useUiStore((s) => s.setTribScreen)
  const [secondsLeft, setSecondsLeft] = useState(60)
  // 是否有弹窗开着 / 是否离开灵田：计时因此冻结，顶栏据此显示暂停提示（否则冻结的倒计时看起来像还在走）
  const [modalBlocking, setModalBlocking] = useState(false)
  const [scenePause, setScenePause] = useState(false)
  const [observedDay, setObservedDay] = useState(currentRealDay)

  // 同步各入口的显示。晨露、打卡与持久化仍由下一次存档动作结算。
  useEffect(() => {
    const refreshDay = () => setObservedDay(currentRealDay())
    const timer = window.setInterval(refreshDay, 15_000)
    document.addEventListener('visibilitychange', refreshDay)
    window.addEventListener('focus', refreshDay)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshDay)
      window.removeEventListener('focus', refreshDay)
    }
  }, [])
  const today = Math.max(observedDay, game.realDay.today)
  const showQuiz = phase !== 'quota' && quizOpen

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
      // 旧计时器可能在换档或切日后、清理前再触发一次，不让它替新进度日结。
      if (state.loadRevision !== loadRevision || state.game.day !== game.day) return
      const ui = useUiStore.getState()
      // 弹窗判定只在这里查一次：暂停计时与顶栏提示共用，保证提示与实际暂停原因一致
      const modalOpen = !!document.querySelector('[data-game-modal]')
      const awayFromField = ui.scene !== 'field' && state.game.phase === 'day'
      setModalBlocking(modalOpen)
      setScenePause(awayFromField)
      if (document.hidden || modalOpen || awayFromField || !state.game.tutorialDone ||
          state.game.phase !== 'day' || state.saveConflict || state.saveError || ui.flash || ui.timePaused ||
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
  }, [game.day, loadRevision])

  // 日志差量 → toast：dispatch 更新 game 后，与上次快照比对新增条目
  const lastLogRef = useRef<{ revision: number; entries: string[] } | null>(null)
  useEffect(() => {
    const current = game.log.map((entry) => JSON.stringify(entry))
    const last = lastLogRef.current
    lastLogRef.current = { revision: loadRevision, entries: current }
    // 两页存档往往有共同的旧日志。换档时重新建立基线，跨日新增通知由载入流程单独发送。
    if (!last || last.revision !== loadRevision) return
    const previous = last.entries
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
  }, [game.log, loadRevision, pushToasts])

  // 渡劫会话存在则自动开屏（T83）：刷新/他页恢复时接续进行中的天劫；平时入口在 TopBar 雷云状态条
  useEffect(() => {
    if (game.tribulation.session) setTribScreen(true)
  }, [game.tribulation.session, setTribScreen])

  // 新档未完成引导时展示 3 步引导
  useEffect(() => {
    if (!tutorialDone) setTutorialStep(1)
  }, [tutorialDone, setTutorialStep])

  // 主界面 BGM = 灵田曲（audio-impl.md §3.3）；挂载时用户已从开始页点击进入，手势解锁已成立
  useEffect(() => {
    setBgmScene('field')
    return () => setBgmScene(null)
  }, [])

  // 场景主体（scenes.md §2.2）：quota 强制大殿（阻塞语义不变，页签同被禁用）
  const effectiveScene = phase === 'quota' ? 'hall' : scene
  // 导入或跨页载入的存档也可能直接进入清点，清掉旧画面的弹窗请求，避免结算后补弹。
  useEffect(() => {
    if (phase === 'quota') useUiStore.setState({ quizOpen: false, settingsOpen: false, meditateOpen: false })
  }, [phase])
  // 进入游戏与切换场景（含月末结算后自动回灵田）时回到页面顶部：开始页、定额面板都要把按钮滚到眼前才点得到，
  // 沿用旧滚动位置会让新画面从中段开始（窄屏上顶栏、导航、操作条整屏不见）
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [effectiveScene])
  // 灵田：操作条排在要事与田块之前，首屏即可浇灌 / 吐纳 / 加速；要事条目增减不改变操作条的位置
  const sceneBody = effectiveScene === 'field' ? (
    <><JourneyPanel today={today} /><FieldGrid key={loadRevision} today={today} /></>
  ) : effectiveScene === 'market' ? (
    <SceneFrame id="market" label="坊市" sub="灵物往来：种子与灵草，在这里各得其所。">
      <MarketContent key={loadRevision} />
    </SceneFrame>
  ) : effectiveScene === 'hall' ? (
    <SceneFrame id="hall" label="宗门大殿" sub="执事在此核对每月定额">
      {phase === 'quota' ? <QuotaPanel key={loadRevision} today={today} /> : <HallSummary />}
    </SceneFrame>
  ) : effectiveScene === 'library' ? (
    <LibraryScene today={today} />
  ) : (
    <CaveScene />
  )

  return (
    // data-season 驱动 theme.css 物候三季底图切换（roadmap-assets.md #23，T78）；seasonOf 自带跨年取模
    <div className="game-world min-h-screen px-2 min-[360px]:px-4 py-3 sm:px-6 lg:px-10 lg:py-5" data-season={seasonOf(monthOf(game.day))}>
      <div className="relative mx-auto max-w-[1440px]">
        <TopBar today={today} secondsLeft={secondsLeft} modalBlocking={modalBlocking} scenePause={scenePause} />
        <SceneNav today={today} />
        <div className="flex gap-5 flex-col lg:flex-row items-stretch">
          <main className="flex-1 flex flex-col gap-3 min-w-0">
            {effectiveScene === 'field' && <ActionPanel key={loadRevision} />}
            <div className="flex-1">
              <EventToasts />
              <div className="flex flex-col gap-3">{sceneBody}</div>
            </div>
          </main>
          <DayLog />
        </div>
      </div>

      {/* 弹层：全屏层（任务堂）独占；坊市 / 洞府 / 藏经阁已场景化（T71/T72/T73），月末定额在大殿面板结算 */}
      {showQuiz && <QuizModal today={today} />}
      {phase !== 'quota' && settingsOpen && <SettingsModal />}
      {/* 入定挂起抉择卡（v10）：day 相自动弹出、z-60 模态；quota 相不弹（定额优先）；入定出关面板打开时延迟弹出
         （T66 走查：先让玩家看清出关摘要，回到灵田后卡再弹）；「搁下」按 id 记忆不重复打扰 */}
      {phase !== 'quota' && !meditateOpen && game.encounter.pendingChoice !== null && choiceDismissedId !== game.encounter.pendingChoice && <EncounterChoiceModal />}
      {phase !== 'quota' && meditateOpen && <MeditateModal />}
      {milestonePending && <MilestoneScreen />}
      {tribScreen && <TribulationScreen />}
      {tutorialStep > 0 && phase !== 'quota' && <Tutorial />}
      {saveError && (
        <div className="fixed bottom-4 right-4 z-[60] bg-warning-50 border border-warning-200 text-warning-500 text-xs rounded-lg px-3 py-2 shadow-lg">
          {saveError}
        </div>
      )}
      <BreakthroughFlash />
      <DebugPanel />
      {saveConflict && <SaveConflictDialog />}
    </div>
  )
}

// 大殿平时态（scenes.md §2.2）：定额储备摘要与月末流程说明；结算面板只在 quota 相渲染
function HallSummary() {
  const g = useGameStore((s) => s.game)
  const { total, freeValue, material, note } = quotaStock(g)
  const onlyField = g.fields.filter(f => f.status !== 'confiscated').length === 1
  return (
    <div className="bg-gray-50/95 border border-gray-200 rounded-2xl shadow-lg px-5 py-4 text-sm text-gray-700 space-y-2">
      <p>宗门定额储备：<b className={freeValue >= QUOTA_TARGET ? 'text-success-500' : 'text-gold-ink'}>{total}</b> / {QUOTA_TARGET} 当量{freeValue >= QUOTA_TARGET ? ' · 足额 ✓' : total >= QUOTA_TARGET ? ` · 缴足需动用${material}` : ''}</p>
      {note && <p className="text-gold-ink">{note}</p>}
      <p>第 30 天结算前记得先收获。缴足得 10 贡献，连续欠缴清零。</p>
      <p>{monthOf(g.day) === 1 ? '首月欠缴免罚。' : ''}次月起欠缴最多扣 {QUOTA_FAIL_CONTRIBUTION} 贡献、{QUOTA_FAIL_STONES} 灵石。</p>
      {g.month.unpaidStreak > 0 ? (
        <p className="rounded-lg bg-gold-pale px-3 py-2 text-gold-ink">
          上月已欠缴。{onlyField ? '仅剩一块灵田，本月再欠也不会收回。' : '本月再欠将收回一块田，优先收空田。没有空田时会清除当茬作物，退还一粒种子。'}
        </p>
      ) : <p>连续两月欠缴会收回一块田，最后一块保留。赎回需 {REDEEM_COST} 贡献。</p>}
    </div>
  )
}
