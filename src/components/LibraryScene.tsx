import { reviewQuota } from '../game/constants'
import { dueCount } from '../game/srs'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore, type LibraryTab } from '../stores/useUiStore'
import { Btn } from './ui'
import SceneFrame from './SceneFrame'
import CommissionContent from './CommissionContent'
import GongfaContent from './GongfaContent'

// 藏经阁场景（T73，scenes.md §2.2）：功课概览卡 + 灵植堂委托 / 功法两页签内嵌现有功能，逻辑零改动。
// 页签态放 uiStore 而非局部 useState：场景外的入口要「切场景 + 定位页签」（scenes.md §2.1，如灵田要事的「查看委托」），
// 藏经阁页签在场景未挂载时也需被定位。页签 accessible name 用「X 页」与场景页签（「藏经阁场景」）区分
const TABS: { id: LibraryTab; label: string; desc: string }[] = [
  { id: 'commission', label: '委托', desc: '灵植堂委托：交付灵草换奖励，不消耗行动力；每月最多接取 1 份' },
  { id: 'gongfa', label: '功法', desc: '查看功法加成；攒足心得与贡献可进阶' },
]

export default function LibraryScene() {
  const tab = useUiStore((s) => s.libraryTab)
  const setTab = useUiStore((s) => s.setLibraryTab)

  return (
    <SceneFrame id="library" label="藏经阁" sub="功课与委托之所">
      <LessonOverview />
      <div role="group" aria-label="藏经阁功能页签" className="bg-gray-50/95 border border-gray-50 rounded-2xl shadow-lg px-3 py-2.5 mt-3 flex items-center gap-2 flex-wrap">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-label={`${t.label}页`}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            title={t.desc}
            className={`min-h-11 px-3 py-1.5 rounded-xl text-sm font-medium border ${
              tab === t.id ? 'bg-primary-500 text-gray-50 border-primary-500' : 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-150'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {tab === 'commission' ? <CommissionContent /> : <GongfaContent />}
      </div>
    </SceneFrame>
  )
}

// 功课概览卡（scenes.md §2.2）：今日任务堂状态 / 奖励 / 复习计划只读派生，
// 「进入任务堂」仍走 QuizModal 模态流程（衬底已换藏经阁内景）
function LessonOverview() {
  const g = useGameStore((s) => s.game)
  const setQuizOpen = useUiStore((s) => s.setQuizOpen)
  const due = dueCount(g.learning.cards, g.realDay.today)
  return (
    <div className="bg-gray-50/95 border border-gray-200 rounded-2xl shadow-lg px-5 py-4 text-sm text-gray-700 flex items-center justify-between gap-4 flex-wrap">
      <div>
        <p>
          今日功课：
          {g.quizDaily.done ? (
            <span className="text-success-500 font-medium">今日奖励已领 ✓</span>
          ) : (
            <span className="text-primary-700 font-medium">今日可领奖励</span>
          )}
          <span className="text-xs text-gray-500 ml-2">（仍可加练，只更新复习计划）</span>
        </p>
        <p className="text-xs text-gray-500 mt-1">
          合格：灵气 +3 · 贡献 +5 · 心得 +8（满分心得再 +4）；复习计划：今日到期 <b className="text-primary-600">{due}</b> 词 · 单场复习配额 {reviewQuota(g.realm)} 词
        </p>
      </div>
      <Btn className="!min-h-11 !px-4" variant={g.quizDaily.done ? 'secondary' : 'primary'}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true })
          setQuizOpen(true)
        }}
        title="10 道背词题：合格 +3 灵气 +5 贡献 +8 心得（满分心得再 +4）；资源奖励每个现实日一次，加练只更新复习计划">
        进入任务堂
      </Btn>
    </div>
  )
}
