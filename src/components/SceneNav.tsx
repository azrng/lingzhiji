import { useState } from 'react'
import { assetUrl } from '../assetUrl'
import { dailyRewardClaimed } from '../game/clock'
import { emergencyEligible } from '../game/economy'
import { dueCount } from '../game/srs'
import { REASON_TEXT } from './reasonText'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore, type SceneId } from '../stores/useUiStore'
import { Btn } from './ui'

// 导航行（scenes.md §2.1，T91 起场景页签与任务堂并成一行）：五个场景页签 + 任务堂，
// 以及只在特定状态出现的「处理待决机缘」「应急领种」。坊市 / 炼丹 / 仓库 / 图鉴 / 灵植堂 / 功法
// 随场景内的页签进入，这里不再重复入口。页签的可见文字是「场景」语义的 accessible name
// （如「坊市场景」），与场景内同名功能页签（「坊市页」等）在自动化定位时不撞车。
// 月末定额清点中页签禁用——大殿定额面板的阻塞语义不变（scenes.md §2.2）
const TABS: { id: SceneId; label: string; icon?: string }[] = [
  { id: 'field', label: '灵田' },
  { id: 'library', label: '藏经阁', icon: 'icon-nav-library.webp' },
  { id: 'market', label: '坊市', icon: 'icon-nav-market.webp' },
  { id: 'hall', label: '大殿', icon: 'icon-nav-hall.webp' },
  { id: 'cave', label: '洞府', icon: 'icon-nav-cave.webp' },
]

export default function SceneNav({ today }: { today: number }) {
  const scene = useUiStore((s) => s.scene)
  const setScene = useUiStore((s) => s.setScene)
  const setQuizOpen = useUiStore((s) => s.setQuizOpen)
  const setChoiceDismissedId = useUiStore((s) => s.setChoiceDismissedId)
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const quota = g.phase === 'quota'
  const [failHint, setFailHint] = useState<string | null>(null)
  // 丹成可领徽记（T72，DES-LINGZHIJI-ALCHEMY-001 §3.3 口径）：成丹才亮在洞府页签上，炼制中不亮
  const brewing = g.alchemy.brewing
  const alchemyDone = brewing !== null && g.day >= brewing.doneDay
  const rewarded = dailyRewardClaimed(g, today)
  const due = dueCount(g.learning.cards, today)
  // quota 强制大殿（scenes.md §2.2）：高亮也跟着落在大殿，避免「高亮灵田、人在大殿」的错位
  const active: SceneId = quota ? 'hall' : scene

  // 带失败提示的行动：reason 转文案短暂显示在行内
  const tryAct = (run: () => { ok: boolean; reason?: string }) => {
    const r = run()
    setFailHint(r.ok ? null : (r.reason ? REASON_TEXT[r.reason] ?? r.reason : '无法执行'))
    if (!r.ok) setTimeout(() => setFailHint(null), 2500)
  }

  return (
    // 窄屏：页签单行等分（图标压在文字上方）、任务堂独占一行；sm 起并成一行
    <nav id="journey-global" tabIndex={-1} aria-label="场景切换" className="bg-gray-50/95 border border-gray-50 rounded-2xl shadow-lg px-3 py-2 mb-3 flex flex-wrap items-center gap-2">
      <div className="flex flex-1 gap-1 sm:flex-none sm:gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-label={`${t.label}场景`}
            aria-description={t.id === 'cave' && alchemyDone ? '丹成可领' : undefined}
            aria-current={active === t.id ? 'true' : undefined}
            disabled={quota}
            onClick={() => setScene(t.id)}
            title={quota ? '月末定额清点中，请先在大殿完成结算' : `前往${t.label}`}
            className={`min-h-11 px-0.5 sm:px-3 py-1 rounded-xl text-sm font-medium border whitespace-nowrap flex flex-1 sm:flex-none flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 ${
              active === t.id ? 'bg-primary-500 text-gray-50 border-primary-500' : 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-150'
            }`}
          >
            {t.icon && <img src={assetUrl(t.icon)} alt="" aria-hidden width={20} height={20} className="flex-none" />}
            <span>{t.label}</span>
            {/* 徽记在窄屏只留火苗，整行等分的页签放不下整句 */}
            {t.id === 'cave' && alchemyDone && (
              <span className="text-xs bg-gold-pale text-gold-ink border border-gold/50 rounded-full px-2 py-0.5">🔥<span className="hidden sm:inline"> 丹成可领</span></span>
            )}
          </button>
        ))}
      </div>
      {quota && <span className="basis-full text-xs text-warning-500 sm:basis-auto sm:ml-1">月末定额清点中 · 请在大殿完成结算</span>}
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <Btn className="!min-h-11 !px-4 w-full sm:w-auto" disabled={quota} variant={rewarded ? 'secondary' : 'primary'}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            setQuizOpen(true)
          }}
          title={rewarded ? '今日奖励已领，可继续加练' : '每日首次完成功课可领取奖励'}>
          任务堂 {rewarded ? '· 今日奖励已领 ✓' : '· 今日可领奖励'}
          {!rewarded && due > 0 && (
            <span className="ml-2 text-xs bg-warning-50 text-warning-500 border border-warning-200 rounded-full px-2 py-0.5">
              📖 全部词库今日到期 {due} 词
            </span>
          )}
        </Btn>
        {g.encounter.pendingChoice && <Btn className="!min-h-11" variant="gold" disabled={quota} onClick={() => setChoiceDismissedId(null)}>处理待决机缘</Btn>}
        {emergencyEligible(g) && (
          <Btn className="!min-h-11" variant="gold" disabled={quota} onClick={() => tryAct(() => act({ type: 'EMERGENCY_SEED' }))}
            title="山穷水尽的救助：库存清空且无种可播时，领 1 枚青灵草种子">应急领种</Btn>
        )}
        {failHint && <span aria-live="polite" className="basis-full text-xs text-warning-500">{failHint}</span>}
      </div>
    </nav>
  )
}
