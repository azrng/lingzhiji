import { GONGFA_COST, GONGFA_NAMES } from '../game/constants'
import { useGameStore } from '../stores/useGameStore'
import { Btn } from './ui'

// 功法进阶：心得 + 贡献双消耗（quiz.md §3.5）
// T73 场景化（scenes.md §2.2）：全局行动栏内弹层改挂藏经阁「功法」页签，逻辑零改动；
// 页签常驻无「关闭」钮，进阶后原地展示新等级
export default function GongfaContent() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const next = g.gongfa + 1
  const maxed = g.gongfa >= 5
  const cost = GONGFA_COST[g.gongfa]
  const effect = ['', '', '所有灵草生长期永久 −1 天', '收获 +15%（向上取整）', '测验合格时灵气 +1', '灌注效果 +1 天（1 灵气 = +2 天）'][next]
  const ok = !maxed && g.resources.insight >= 100 && g.resources.contribution >= cost
  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-5 py-5 sm:px-6">
      <h3 className="font-serif text-lg tracking-widest text-gray-800">功法进阶</h3>
      <div className="text-sm text-gray-700 space-y-2 mt-3">
        <p>当前：<b>Lv{g.gongfa}</b>（Lv3 {GONGFA_NAMES[3]} · Lv4 {GONGFA_NAMES[4]} · Lv5 {GONGFA_NAMES[5]}）</p>
        {maxed ? <p>功法已修至最高等级。</p> : <p>下一级：<b>Lv{next}</b> —— {effect}</p>}
        {!maxed && <p className="text-xs text-gray-500">消耗：心得 100{cost ? ` + 贡献 ${cost}` : ''}；心得余额保留</p>}
        {!maxed && <div className="flex gap-4 text-xs text-gray-500">
          <span>心得 {g.resources.insight}/100</span>
          <span className={g.resources.contribution < cost ? 'text-error-500' : ''}>贡献 {g.resources.contribution}/{cost}</span>
        </div>}
      </div>
      <div className="flex justify-end gap-3 mt-5">
        {!maxed && <Btn disabled={!ok} onClick={() => act({ type: 'GONGFA_UP' })}>进阶</Btn>}
      </div>
      {!ok && !maxed && <p className="text-xs text-error-500 mt-2">心得或贡献不足，完成任务堂可获得心得与贡献。</p>}
    </div>
  )
}
