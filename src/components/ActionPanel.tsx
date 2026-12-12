import { useEffect, useMemo, useState } from 'react'
import { MEDITATE_QI_EVERY, MONTH_DAYS } from '../game/constants'
import { meditationQi, qiCap } from '../game/progression'
import { dayInMonth } from '../game/economy'
import { fieldCare } from '../game/fieldCare'
import { accelerationBlock, accelerationPlan } from '../game/meditate'
import { REASON_TEXT } from './reasonText'
import { useGameStore } from '../stores/useGameStore'
import { Btn, Modal } from './ui'

// 灵田操作条（scenes.md §2.1）：种田与时间操作只在灵田场景，排在要事与田块之前；
// 任务堂等跨场景入口见 SceneNav（END_DAY 后不再门控任务堂，奖励锚现实日）
export default function ActionPanel() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const [accelerateOpen, setAccelerateOpen] = useState(false)
  const [waitHarvest, setWaitHarvest] = useState(false)
  const [failHint, setFailHint] = useState<string | null>(null)

  useEffect(() => {
    if (!failHint) return
    const timer = window.setTimeout(() => setFailHint(null), 2500)
    return () => window.clearTimeout(timer)
  }, [failHint])

  const night = g.storyArts.includes('night') && !g.tunaUsedToday && g.ap > 0
    ? (g.resources.qi < qiCap(g.realm) ? ' · 灵气 +1' : ' · 灵气已满')
    : ''
  const noGrowing = !g.fields.some((f) => f.status === 'growing')
  const monthDay = dayInMonth(g.day)
  const hasMature = g.fields.some((f) => f.status === 'mature')
  const canEndDay = monthDay >= 29 || (hasMature && g.ap === 0)
  const accelerateReason = accelerationBlock(g)
  const care = useMemo(() => fieldCare(g, !accelerateReason), [g, accelerateReason])
  const boost = care.irrigation
  const apNote = care.reserve ? 'harvest-ap' : undefined
  const waterNote = [apNote, care.water && 'water-advice'].filter(Boolean).join(' ')
  const mode = waitHarvest && !noGrowing ? 'harvest' : 'short'
  const plan = useMemo(() => accelerateOpen ? accelerationPlan(g, mode) : null, [g, accelerateOpen, mode])

  // 带失败提示的行动：reason 转文案短暂显示在面板底部
  const tryAct = (run: () => { ok: boolean; reason?: string }) => {
    const r = run()
    setFailHint(r.ok ? null : (r.reason ? REASON_TEXT[r.reason] ?? r.reason : '无法执行'))
  }

  return (
    <section id="journey-actions" tabIndex={-1} className="@container bg-gray-50/95 border border-gray-50 rounded-3xl shadow-lg px-4 py-3 sm:px-5">
      {/* 标题、按钮与行动力同一条流水排布：桌面一行；窄屏标题视觉隐藏（保留给读屏），按钮自动换行，行动力靠右 */}
      <div className="flex flex-wrap items-center gap-1 min-[360px]:gap-2">
        <h2 className={`sr-only ${canEndDay ? '@min-[56rem]:not-sr-only' : 'sm:not-sr-only'} font-serif text-xl tracking-wide text-info-600`}>今日修行</h2>
        <Btn className="!min-h-11 !px-3" variant="secondary" onClick={() => tryAct(() => act({ type: 'WATER' }))} disabled={g.ap < 1 || g.wateredToday || noGrowing}
          aria-describedby={waterNote || undefined}
          title={g.wateredToday ? '今日已浇灌' : g.ap < 1 ? REASON_TEXT.NO_AP : noGrowing ? REASON_TEXT.NO_CROP : '消耗 1 行动力，全田今日免缺水；缺水累计第 3 天会减产'}>
          浇灌 <span className="text-xs opacity-70">1 行动力</span>
        </Btn>
        <Btn className="!min-h-11 !px-3" variant="secondary" onClick={() => tryAct(() => act({ type: 'IRRIGATE' }))} disabled={g.resources.qi < 1 || noGrowing}
          aria-describedby={boost ? 'irrigation-advice' : undefined}
          title={noGrowing ? REASON_TEXT.NO_CROP : !boost ? REASON_TEXT.NO_QI : `消耗 1 灵气，生长中灵植最多推进 ${boost.days} 天，不消耗行动力`}>
          灌注 <span className="text-xs opacity-70">1 灵气{g.pendingTomorrow.infusionDouble && ' · 翻倍'}</span>
        </Btn>
        <Btn className="!min-h-11 !px-3" variant="secondary" onClick={() => tryAct(() => act({ type: 'TUNA' }))} disabled={g.tunaUsedToday || g.ap < 1}
          aria-describedby={apNote}
          title={g.tunaUsedToday ? '今日已修炼' : g.ap < 1 ? REASON_TEXT.NO_AP : `消耗 1 行动力，修为 +1${night}`}>
          吐纳 <span className="text-xs opacity-70">1 行动力{night}</span>
        </Btn>
        <Btn className="!min-h-11 !px-3" variant="secondary" onClick={() => setAccelerateOpen(true)} disabled={!!accelerateReason}
          title={accelerateReason ?? '查看加速天数与停止原因'}>加速时光</Btn>
        {canEndDay && (
          <Btn className="!min-h-11 !px-3" variant="secondary" onClick={() => tryAct(() => act({ type: 'END_DAY' }))}>
            {monthDay === 30 ? '准备好了，结算定额' : '准备好了，进入次日'}
          </Btn>
        )}
        <div className="ml-auto flex items-center gap-1 min-[360px]:gap-2 rounded-full bg-warning-50 px-1 min-[360px]:px-3 py-1.5" title="每日 3 点、次日回满：浇灌/吐纳/收获各 1 点，开荒 2 点；坊市、播种、灌注不消耗">
          <span className="text-xs text-gray-600 min-[360px]:tracking-widest">行动力</span>
          <span className="hidden min-[360px]:flex gap-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`w-3 h-3 rotate-45 rounded-sm border ${i < g.ap ? 'bg-gold border-warning-400' : 'bg-transparent border-gray-300'}`} />
            ))}
          </span>
          <span className="text-sm font-semibold text-gold-ink">{g.ap}/3</span>
        </div>
      </div>
      <div aria-live="polite" className="space-y-1.5 text-xs leading-5 text-gray-700 empty:hidden mt-2">
        {(care.reserve || care.risk) && (
          <div className="flex flex-wrap gap-x-5 rounded-lg bg-gold-pale px-3 py-1.5 text-gold-ink">
            {care.reserve && <p id="harvest-ap" className="font-medium">{care.reserve}</p>}
            {care.risk && <p id="water-advice">{care.water}</p>}
          </div>
        )}
        {!care.risk && care.water && <p id="water-advice">{care.water}</p>}
        {boost && <p id="irrigation-advice" className="text-primary-800">
          {boost.hint || `灌注一次，全田生长 +${boost.days} 天`}
        </p>}
      </div>
      <div className="flex flex-wrap gap-x-3">
        {accelerateReason && <p className="mt-2 text-xs text-gray-600">加速时光：{accelerateReason}</p>}
        {(g.wateredToday || g.tunaUsedToday || failHint) && (
          <div aria-live="polite" className="text-xs text-gray-600 mt-2">
            {g.wateredToday && '今日已浇灌 ✓ '}
            {g.tunaUsedToday && '今日已吐纳 ✓ '}
            {failHint && <span className="text-warning-500">{failHint}</span>}
          </div>
        )}
      </div>

      {accelerateOpen && plan && (
        <Modal title="加速时光" onClose={() => setAccelerateOpen(false)} footer={<>
          <Btn className="!min-h-11" variant="secondary" onClick={() => setAccelerateOpen(false)}>取消</Btn>
          <Btn className="!min-h-11" onClick={() => {
            tryAct(() => act({ type: 'MEDITATE', days: plan.days }))
            setAccelerateOpen(false)
          }}>加速 {plan.days} 天</Btn>
        </>}>
          {!noGrowing && (
            <label className="mb-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-primary-200 bg-primary-50 px-3 py-2 text-sm text-primary-800">
              <input type="checkbox" aria-label="等到可收获" aria-describedby="harvest-wait-note" checked={waitHarvest} onChange={e => setWaitHarvest(e.target.checked)} className="size-5 shrink-0 accent-primary-700" />
              <span>等到可收获<span id="harvest-wait-note" className="mt-0.5 block text-xs leading-5 text-gray-600">两株同熟可相融，最晚到第 29 天。未勾选时最多加速 3 天。</span></span>
            </label>
          )}
          <div aria-live="polite" className="space-y-2 text-sm leading-6 text-gray-700">
            <div>
              <p className="text-base font-medium text-info-600">将推进 <b className="text-primary-800">{plan.days} 天</b>，到本月第 {plan.monthDay} 天</p>
              <p className="text-gray-600">停止原因：{plan.reason}</p>
            </div>
            {plan.collect.length > 0 && <p className="text-primary-800">
              {plan.collect.join('、')} 号田可收获{plan.paired.length === plan.collect.length
                ? '并相融' : plan.paired.length ? `，其中 ${plan.paired.join('、')} 号田可相融` : ''}。
            </p>}
            {plan.keepHints.map(hint => <p key={hint} className="rounded-lg bg-gold-pale px-3 py-2 text-gold-ink">{hint}。</p>)}
            {plan.waitHints.map(hint => <p key={hint} className="text-gold-ink">{hint}。</p>)}
            {plan.nextHint && <p>推进后，{plan.nextHint}。</p>}
            {plan.quotaHint && <p className="text-gold-ink">推进后 · {plan.quotaHint}</p>}
            <p className="text-primary-700">
              {plan.qiGain > 0 && `本次聚灵 +${plan.qiGain} · `}
              {plan.overflow > 0 && <span className="text-warning-500">灵气上限溢出 {plan.overflow} 点。</span>}
              再累计加速 {plan.remaining} 天可聚灵{plan.monthDay + plan.remaining > MONTH_DAYS - 1 && '（可跨月）'}。
            </p>
          </div>
          {g.pendingTomorrow.infusionDouble && <p className="mt-2 text-sm text-warning-500">今日灌注翻倍，推进后本次效果结束。</p>}
          <p className="mt-2 text-xs leading-5 text-gray-600">期间免缺水，事件照常发生。每加速 {MEDITATE_QI_EVERY} 天聚灵 {meditationQi(g)} 点。</p>
        </Modal>
      )}
    </section>
  )
}
