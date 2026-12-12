import { useState } from 'react'
import { streakAt } from '../game/clock'
import { dayInMonth, monthOf } from '../game/economy'
import { QI_CAP, REALM_EXP, REALM_NAMES, seasonDefOf } from '../game/constants'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import CalendarModal from './CalendarModal'
import { assetUrl } from '../assetUrl'
import { qiSources } from './reasonText'
import { Pips, Sprite } from './ui'

// 顶部状态栏：日期、境界与修为进度、资源、道心入口、设置入口
// modalBlocking / scenePause：有弹窗开着或处于灵田之外的场景时自动计时冻结（由 App 的计时器判定后传入）
export default function TopBar({ today, secondsLeft, modalBlocking, scenePause }: { today: number; secondsLeft: number; modalBlocking: boolean; scenePause: boolean }) {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const setTribScreen = useUiStore((s) => s.setTribScreen)
  const next = REALM_EXP[g.realm + 1] ?? REALM_EXP[g.realm]
  const cur = REALM_EXP[g.realm]
  const pct = g.realm >= 9 ? 100 : Math.min(100, Math.round(((g.cultivation - cur) / (next - cur)) * 100))
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen)
  const timePaused = useUiStore((s) => s.timePaused)
  const setTimePaused = useUiStore((s) => s.setTimePaused)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const checkedToday = g.streak.lastCheckinDay === today
  const monthDay = dayInMonth(g.day)
  const quota = g.phase === 'quota'
  let clockText = monthDay === 30 ? `月末 · 请准备定额，约 ${secondsLeft} 秒后结算` : `约 ${secondsLeft} 秒后自动进入下一日`
  if (quota) clockText = '定额清点中 · 结算后进入下一日'
  else if (timePaused) clockText = `时间已暂停 · 剩余 ${secondsLeft} 秒`
  else if (g.encounter.pendingChoice) clockText = '机缘待决 · 结清后时间继续'
  else if (modalBlocking) clockText = `弹窗期间计时已暂停 · 剩余 ${secondsLeft} 秒`
  else if (scenePause) clockText = `离开灵田 · 计时已暂停 · 剩余 ${secondsLeft} 秒`

  return (
    // 窄屏：品牌与入口同一行，时日 / 境界 / 资源各占整行；md 起横向排开，放不下时整块换行（按钮不逐字折行）。
    // DOM 按桌面的视觉顺序排列（键盘 Tab 自左向右），窄屏的行序靠 order 调整
    <header className="bg-gray-50/95 border border-gray-50 rounded-2xl shadow-lg px-3 py-2 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 sm:px-5 md:py-3 md:gap-5 lg:gap-6">
      <div className="order-1 flex items-center gap-3 md:order-none md:pr-4 md:border-r border-gray-200">
        <div className="hidden min-[360px]:grid h-12 w-12 place-items-center rounded-xl bg-primary-700 font-serif text-2xl text-gray-50">植</div>
        <div><div className="font-serif text-xl tracking-widest text-primary-900">灵植记</div><div className="hidden text-xs text-gray-500 sm:block">青云宗 · 灵植堂</div></div>
      </div>
      {/* 时日与暂停开关并排：暂停按钮不再独占一行 */}
      <div className="order-3 flex basis-full min-w-0 items-center gap-2 md:order-none md:basis-auto">
        <div className="min-w-0">
          <div className="hidden text-xs text-gray-500 tracking-widest md:block">入宗时日</div>
          <div className="text-base text-info-600 font-semibold tracking-wide md:mt-1">
            第 {monthOf(g.day)} 月 · 第 {monthDay} 天
            <span className="ml-1.5 text-xs font-normal text-primary-600">{seasonDefOf(monthOf(g.day)).name}</span>
          </div>
          <div className="mt-1 text-xs text-gray-600">{clockText}</div>
        </div>
        <button type="button" disabled={quota} onClick={() => setTimePaused(!timePaused)} aria-pressed={timePaused} className="min-h-11 shrink-0 whitespace-nowrap text-sm text-primary-700 underline underline-offset-2 disabled:text-gray-500 disabled:no-underline">{timePaused ? '继续时间' : '暂停时间'}</button>
      </div>
      <div className="order-4 basis-full min-w-0 md:order-none md:basis-auto md:min-w-40" title={g.realm >= 9 ? '筑基已成，可继续培育杂交灵植' : '吐纳和收获可得修为，练气九层圆满后需渡劫筑基'}>
        <div className="hidden text-xs text-gray-500 tracking-widest md:block">当前境界</div>
        {/* 窄屏把境界名 / 进度条 / 修为排成一行，省掉两行标签 */}
        <div className="flex flex-wrap items-center gap-x-2 md:block">
          <div className="text-base text-info-600 font-semibold">{REALM_NAMES[g.realm]}</div>
          <div className="h-2 flex-1 bg-gray-200 rounded-full overflow-hidden md:flex-none md:w-36 md:mt-1">
            <div className="h-full bg-gold rounded-full" style={{ width: `${pct}%` }} />
          </div>
          <div className="text-xs text-gray-500 md:mt-0.5">修为 {g.cultivation}{g.realm < 9 && `/${next}`}<span className="ml-1.5" title="修炼加成等级；详情与进阶见藏经阁「功法」页">功法 Lv{g.gongfa}</span></div>
        </div>
        {/* 雷云压顶状态条（T83）：pending 且未在会话中才显示；quota 相禁开（引擎同拒 INVALID_PHASE），按钮灰显并提示 */}
        {g.tribulation.status === 'pending' && !g.tribulation.session && (
          <button
            type="button"
            disabled={quota}
            onClick={() => {
              const r = act({ type: 'TRIB_START' })
              if (r.ok) setTribScreen(true)
            }}
            title={quota ? '月末清点中，结算后可开劫' : '修为圆满，雷云压顶：9 道劫雷限时拼写，3 盏心灯容错，失败零损耗可重试'}
            className="fx-trib-glow mt-2 min-h-11 basis-full w-full px-3 py-2 rounded-xl text-xs font-semibold tracking-wider bg-gold text-gray-900 hover:bg-warning-200 disabled:opacity-60 disabled:cursor-not-allowed md:basis-auto"
          >
            ⚡ 雷云压顶 · 渡劫
          </button>
        )}
      </div>
      <div className="order-5 basis-full flex items-center gap-x-2 min-[360px]:gap-x-3 gap-y-2 flex-wrap text-sm rounded-xl bg-primary-50/70 px-3 py-2 md:order-none md:basis-auto">
        <Res col={0} row={0} label="灵石" value={g.resources.stones} />
        <Res col={1} row={0} label="贡献" value={g.resources.contribution} />
        {/* 与 Res 同构（上行图标+数值、下行二字标签），上限并入数值展示保证上限变化时当前值清晰 */}
        <div title={`灵气来源：${qiSources(g)}；播种与灌注消耗；当前上限 ${QI_CAP[g.realm]}`}>
          <div className="flex items-center gap-1.5">
            <Sprite sheet="resource-icons-sheet.webp" cols={4} rows={2} col={2} row={0} size={18} />
            <b className="text-info-600 tabular-nums">{g.resources.qi}/{QI_CAP[g.realm]}</b>
            <span className="hidden min-[360px]:contents"><Pips value={g.resources.qi} cap={QI_CAP[g.realm]} /></span>
          </div>
          <div className="text-xs text-gray-600 mt-0.5">灵气</div>
        </div>
        <Res col={3} row={0} label="心得" value={g.resources.insight} />
      </div>
      <div className="order-2 ml-auto flex shrink-0 items-center gap-2 md:order-none md:gap-3">
        {/* 道心徽标（real-day.md §4）：🕯 + 连胜数，当日已打卡 ✓ / 未打卡 ⚠，点击开修行日历 */}
        <button
          onClick={() => setCalendarOpen(true)}
          title={checkedToday ? '今日已打卡 · 点击查看修行日历' : '今日未打卡：完成 10 题即算，答错也算 · 点击查看修行日历'}
          className={`min-h-11 px-2 sm:px-3 py-2 rounded-xl text-sm font-medium border whitespace-nowrap flex items-center gap-1.5 ${
            checkedToday ? 'bg-success-50 border-success-200 text-success-500' : 'bg-warning-50 border-warning-200 text-warning-500'
          }`}
        >
          {/* 道心烛火图标（roadmap-assets.md #11）：替换原 emoji 🕯 兜底 */}
          <img src={assetUrl('icon-daoxin-candle.webp')} alt="" aria-hidden width={18} height={18} className="flex-none" />
          <span>道心 {streakAt(g, today).count}</span>
          <span aria-label={checkedToday ? '今日已打卡' : '今日未打卡'}>{checkedToday ? '✓' : '⚠'}</span>
        </button>
        <button
          disabled={quota}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            setSettingsOpen(true)
          }}
          title={quota ? '请先在大殿完成月末清点' : undefined}
          className="min-h-11 px-3 sm:px-4 py-2 rounded-xl text-sm font-medium bg-gray-50 text-gray-700 border border-gray-300 enabled:hover:bg-gray-150 disabled:bg-gray-150 disabled:text-gray-500 whitespace-nowrap"
        >
          设置
        </button>
      </div>
      {calendarOpen && <CalendarModal today={today} onClose={() => setCalendarOpen(false)} />}
    </header>
  )
}

// 资源悬浮说明（口径与引擎一致）：新增资源时在此登记一句来源与用途
const RES_TIPS: Record<string, string> = {
  灵石: '通货：出售灵草与行情事件获得；坊市购买消耗',
  贡献: '任务堂合格 +5、月末足额缴定额 +10；用于赎回灵田（100）与功法进阶',
  心得: '任务堂与功法残卷获得；攒 100 可功法进阶一级',
}

function Res({ col, row, label, value }: { col: number; row: number; label: string; value: number }) {
  return (
    <div title={RES_TIPS[label]}>
      <div className="flex items-center gap-1.5">
        <Sprite sheet="resource-icons-sheet.webp" cols={4} rows={2} col={col} row={row} size={18} />
        <b className="text-info-600 tabular-nums">{value}</b>
      </div>
      <div className="text-xs text-gray-600 mt-0.5">{label}</div>
    </div>
  )
}
