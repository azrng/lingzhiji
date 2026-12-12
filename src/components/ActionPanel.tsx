import { useMemo, useState } from 'react'
import { dayInMonth } from '../game/economy'
import { meditateRunInfo } from '../game/meditate'
import { hybridForField } from '../game/farming'
import { REASON_TEXT } from './reasonText'
import { useGameStore } from '../stores/useGameStore'
import { Btn, Modal } from './ui'

// 灵田操作条（scenes.md §2.1）：种田与时间操作只在灵田场景，排在要事与田块之前；
// 任务堂等跨场景入口见 SceneNav（END_DAY 后不再门控任务堂，奖励锚现实日）
export default function ActionPanel() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const [accelerateOpen, setAccelerateOpen] = useState(false)
  const [failHint, setFailHint] = useState<string | null>(null)

  const noGrowing = !g.fields.some((f) => f.status === 'growing')
  const monthDay = dayInMonth(g.day)
  const hasMature = g.fields.some((f) => f.status === 'mature')
  // 一株父本提前成熟时允许等待其相邻父本，双方成熟后再停下收获。
  const waitingForHybrid = hasMature && g.fields.filter((f) => f.status === 'mature')
    .every((f) => hybridForField(g.fields, f.id) && !hybridForField(g.fields, f.id, true))
  const accelerateDays = Math.min(3, 29 - monthDay)
  const canAccelerate = accelerateDays > 0 && (!hasMature || waitingForHybrid) && !g.encounter.pendingChoice
  const accelerateReason = g.encounter.pendingChoice ? '请先处理待决机缘' : accelerateDays <= 0 ? '已接近月末，请准备后继续' : hasMature ? (g.ap === 0 ? '请先进入次日恢复行动力，再收获成熟灵草' : '请先收获成熟灵草') : '暂时无法加速'

  // 先在副本逐日推演，展示实际跨度；单次最多三天并在关键事件处停下。
  const plan = useMemo(() => {
    if (!canAccelerate) return null
    const preview = meditateRunInfo(g, accelerateDays)
    if (!preview) return null
    const stop = preview.perDay.find((day) => day.matured.length > 0 ||
      (g.alchemy.brewing !== null && g.alchemy.brewing.doneDay > g.day && day.day >= g.alchemy.brewing.doneDay) ||
      day.events.some((event) => event.name.startsWith('机缘待决·')))
    const reason = stop?.matured.length ? '灵草成熟' : stop && g.alchemy.brewing && g.alchemy.brewing.doneDay > g.day && stop.day >= g.alchemy.brewing.doneDay ? '丹成可领' : stop ? '出现待决机缘' : monthDay + accelerateDays === 29 ? '接近月末' : '已达单次上限'
    return { days: stop?.dayOffset ?? accelerateDays, reason }
  }, [g, accelerateDays, canAccelerate, monthDay])

  // 带失败提示的行动：reason 转文案短暂显示在面板底部
  const tryAct = (run: () => { ok: boolean; reason?: string }) => {
    const r = run()
    setFailHint(r.ok ? null : (r.reason ? REASON_TEXT[r.reason] ?? r.reason : '无法执行'))
    if (!r.ok) setTimeout(() => setFailHint(null), 2500)
  }

  return (
    <section id="journey-actions" tabIndex={-1} className="bg-gray-50/95 border border-gray-50 rounded-3xl shadow-lg px-4 py-3 sm:px-5">
      {/* 标题、按钮与行动力同一条流水排布：桌面一行；窄屏标题视觉隐藏（保留给读屏），按钮自动换行，行动力靠右 */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <h2 className="sr-only sm:not-sr-only sm:mr-2 font-serif text-xl tracking-widest text-info-600">今日修行</h2>
        <Btn className="!min-h-11 !px-3 sm:!px-4" variant="secondary" onClick={() => tryAct(() => act({ type: 'WATER' }))} disabled={g.ap < 1 || g.wateredToday || noGrowing}
          title={g.wateredToday ? '今日已浇灌' : g.ap < 1 ? REASON_TEXT.NO_AP : noGrowing ? REASON_TEXT.NO_CROP : '消耗 1 行动力，全田今日免缺水；缺水累计第 3 天会减产'}>
          浇灌 <span className="text-xs opacity-70">1 行动力</span>
        </Btn>
        <Btn className="!min-h-11 !px-3 sm:!px-4" variant="secondary" onClick={() => tryAct(() => act({ type: 'IRRIGATE' }))} disabled={g.resources.qi < 1 || noGrowing}
          title={noGrowing ? REASON_TEXT.NO_CROP : g.resources.qi < 1 ? REASON_TEXT.NO_QI : '消耗 1 灵气，加速生长中灵田'}>
          灌注 <span className="text-xs opacity-70">1 灵气{g.pendingTomorrow.infusionDouble && ' · 翻倍'}</span>
        </Btn>
        <Btn className="!min-h-11 !px-3 sm:!px-4" variant="secondary" onClick={() => tryAct(() => act({ type: 'TUNA' }))} disabled={g.tunaUsedToday || g.ap < 1}
          title={g.tunaUsedToday ? '今日已修炼' : g.ap < 1 ? REASON_TEXT.NO_AP : '消耗 1 行动力，修为 +1'}>
          吐纳 <span className="text-xs opacity-70">1 行动力</span>
        </Btn>
        <Btn className="!min-h-11 !px-3 sm:!px-4" variant="secondary" onClick={() => setAccelerateOpen(true)} disabled={!canAccelerate}
          title={canAccelerate ? '查看加速天数与停止原因' : accelerateReason}>加速时光</Btn>
        {(monthDay >= 29 || (hasMature && g.ap === 0)) && (
          <Btn className="!min-h-11 !px-3 sm:!px-4" variant="secondary" onClick={() => tryAct(() => act({ type: 'END_DAY' }))}>
            {monthDay === 30 ? '准备好了，结算定额' : '准备好了，进入次日'}
          </Btn>
        )}
        <div className="ml-auto flex items-center gap-2 rounded-full bg-warning-50 px-3 py-1.5 sm:px-4 sm:py-2" title="每日 3 点、次日回满：浇灌/吐纳/收获各 1 点，开荒 2 点；坊市、播种、灌注不消耗">
          <span className="text-xs text-gray-600 tracking-widest">行动力</span>
          <span className="flex gap-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`w-3 h-3 rotate-45 rounded-sm border ${i < g.ap ? 'bg-gold border-warning-400' : 'bg-transparent border-gray-300'}`} />
            ))}
          </span>
          <span className="text-sm font-semibold text-gold-ink">{g.ap}/3</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-3">
        {!canAccelerate && <p className="mt-2 text-xs text-gray-600">加速时光：{accelerateReason}</p>}
        {(g.wateredToday || g.tunaUsedToday || failHint) && (
          <div aria-live="polite" className="text-xs text-gray-600 mt-2">
            {g.wateredToday && '今日已浇灌 ✓ '}
            {g.tunaUsedToday && '今日已吐纳 ✓ '}
            {failHint && <span className="text-warning-500">{failHint}</span>}
          </div>
        )}
      </div>

      {accelerateOpen && plan && (
        <Modal title="加速时光" onClose={() => setAccelerateOpen(false)}>
          <p className="text-sm text-gray-700">将推进 <b>{plan.days} 天</b>，停止原因：{plan.reason}。</p>
          <p className="mt-2 text-sm text-gray-600">期间灵田免缺水，每满三天获得一点灵气；事件照常发生。</p>
          <div className="mt-5 flex justify-end gap-3">
            <Btn variant="secondary" onClick={() => setAccelerateOpen(false)}>取消</Btn>
            <Btn onClick={() => { tryAct(() => act({ type: 'MEDITATE', days: plan.days })); setAccelerateOpen(false) }}>加速 {plan.days} 天</Btn>
          </div>
        </Modal>
      )}
    </section>
  )
}
