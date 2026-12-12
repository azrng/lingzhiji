import { useEffect, useMemo, useState } from 'react'
import { currentRealDay } from '../game/clock'
import { reviewQuota } from '../game/constants'
import { dueWordsForLib } from '../game/quiz'
import { dueCount } from '../game/srs'
import type { LibId } from '../game/types'
import { LIBS } from '../game/wordbank'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore, type LibraryTab } from '../stores/useUiStore'
import SceneFrame from './SceneFrame'
import CommissionContent from './CommissionContent'
import GongfaContent from './GongfaContent'
import StudyRecords, { LibraryLessonCard } from './StudyRecords'
import { REASON_TEXT } from './reasonText'

// 藏经阁展示功课概览、学习记录，以及灵植堂委托和功法两个页签。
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
      <LibraryLearning />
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

function LibraryLearning() {
  const g = useGameStore((s) => s.game)
  const setQuizOpen = useUiStore((s) => s.setQuizOpen)
  const [observedDay, setObservedDay] = useState(currentRealDay)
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

  const today = Math.max(observedDay, g.realDay.today)
  const { cards, libs } = g.learning
  const records = useMemo(() => {
    const read = (lib: LibId) => ({
      attempts: libs[lib].attempts,
      distinct: libs[lib].distinctWords.length,
      totalWords: LIBS[lib].length,
      firstCorrect: libs[lib].firstCorrect,
      reviewCorrect: libs[lib].reviewCorrect,
      due: dueWordsForLib(cards, today, lib).length,
    })
    return { cet4: read('cet4'), cet6: read('cet6') }
  }, [cards, libs, today])
  const session = g.quizDaily.session

  const openReview = (lib: LibId) => {
    const { game, act } = useGameStore.getState()
    if (!game.quizDaily.session) {
      const result = act({ type: 'QUIZ_REVIEW_BEGIN', lib })
      if (!result.ok) return REASON_TEXT[result.reason ?? 'REVIEW_UNAVAILABLE'] ?? REASON_TEXT.REVIEW_UNAVAILABLE
    }
    setQuizOpen(true)
    return null
  }

  return (
    <>
      <LibraryLessonCard rewarded={g.quizDaily.done && today === g.realDay.today} due={dueCount(cards, today)}
        quota={reviewQuota(g.realm)} onOpen={() => setQuizOpen(true)} />
      <StudyRecords records={records} initialLib={session?.lib ?? g.learning.currentLib} session={session} onReview={openReview} />
    </>
  )
}
