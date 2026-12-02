import { useRef, type ReactNode } from 'react'
import { assetUrl } from '../assetUrl'
import { monthOf } from '../game/economy'
import { characterImage } from '../game/characters'
import { HYBRIDS, TRIB_QUESTIONS } from '../game/constants'
import { LIBS } from '../game/wordbank'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { useModalFocus } from './ui'
import FoundationNext from './FoundationNext'

// 筑基结算（progression.md §3.4）：一次性全屏成绩单；恢复后未标记仍会重新展示
export default function MilestoneScreen() {
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalFocus(dialogRef)
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const setScene = useUiStore((s) => s.setScene)
  const setCaveTab = useUiStore((s) => s.setCaveTab)
  const c4 = g.learning.libs.cet4
  const c6 = g.learning.libs.cet6
  return (
    <div ref={dialogRef} data-game-modal tabIndex={-1} role="dialog" aria-modal="true" aria-label="突破筑基" className="fixed inset-0 z-[65] bg-info-600 overflow-y-auto">
      <img src={assetUrl('breakthrough-aura.webp')} alt="" className="absolute inset-0 w-full h-full object-cover opacity-80" />
      <div className="relative z-10 max-w-xl mx-auto min-h-full flex flex-col items-center justify-center px-6 py-12">
        <div className="text-[12px] text-gold-pale tracking-[0.42em] mb-3">FOUNDATION ESTABLISHED</div>
        <h1 className="font-serif text-5xl text-gold-pale tracking-[0.14em] font-bold">突破筑基</h1>
        <img src={characterImage(g.characterId)} alt="" className="h-44 my-6 drop-shadow-lg" />
        <div className="w-full bg-gray-50/95 rounded-2xl shadow-lg p-6 text-sm text-gray-700 flex flex-col gap-2">
          <div className="font-serif text-lg text-info-600 tracking-widest mb-1">本局成绩单</div>
          <Row k="入宗时长" v={`${g.day} 个游戏日（第 ${monthOf(g.day)} 月）`} />
          <Row k="修为" v={`${g.cultivation}（累计，不清零）`} />
          {/* 渡劫行（T83）：仅渡劫已成且有战绩时展示；9/9 金身加金色徽记 */}
          {g.tribulation.status === 'done' && (g.tribulation.attempts > 0 || g.tribulation.best > 0) && (
            <Row
              k="筑基渡劫"
              v={
                <span>
                  第 {g.tribulation.attempts + 1} 次渡劫 · 击散 {g.tribulation.best}/{TRIB_QUESTIONS} · 心灯余 {g.tribulation.best - 6}
                  {g.tribulation.best === TRIB_QUESTIONS && <b className="ml-2 text-gold">🏆 劫火金身</b>}
                </span>
              }
            />
          )}
          <Row k="功法" v={`Lv${g.gongfa}`} />
          <Row k="灵田" v={`${g.fields.length} 块`} />
          <Row k="四级词库" v={`任务 ${c4.sessions} 次 · 作答 ${c4.attempts} 词次 · 学过 ${c4.distinctWords.length}/${LIBS.cet4.length} 词 · 首答正确率 ${pct(c4.firstCorrect)} · 复习正确率 ${pct(c4.reviewCorrect)}`} />
          <Row k="六级词库" v={`任务 ${c6.sessions} 次 · 作答 ${c6.attempts} 词次 · 学过 ${c6.distinctWords.length}/${LIBS.cet6.length} 词 · 首答正确率 ${pct(c6.firstCorrect)} · 复习正确率 ${pct(c6.reviewCorrect)}`} />
          <Row k="定额" v={g.month.ledger.length ? g.month.ledger.map((l) => `第${l.month}月${l.detail}`).join('、') : '尚无结算记录'} />
          <p className="text-xs text-gray-600 mt-2">学习数据用于回顾，不代表单词掌握程度。</p>
        </div>
        <p className="mt-5 text-sm text-gold-pale">本版暂无后续境界，你仍可继续种植与修行。</p>
        <div className="mt-4 w-full">
          <FoundationNext
            hasHybridSeed={HYBRIDS.some((hybrid) => g.seeds[hybrid.id] > 0)}
            onContinue={() => { if (act({ type: 'MILESTONE_SHOWN' }).ok) setScene('field') }}
            onCodex={() => { if (act({ type: 'MILESTONE_SHOWN' }).ok) { setCaveTab('codex'); setScene('cave') } }}
          />
        </div>
      </div>
    </div>
  )
}

const pct = (r: { hit: number; total: number }) => (r.total === 0 ? '—' : `${Math.round((r.hit / r.total) * 100)}%`)

function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-gray-100 pb-1.5">
      <span className="text-gray-500 flex-none">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  )
}
