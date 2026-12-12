import { journeyGuidance } from '../game/journey'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import JourneyGuidance from './JourneyGuidance'

// 所有入口只导航到现有功能；消耗和结算仍由原有界面发起。
export default function JourneyPanel({ today }: { today: number }) {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const setScene = useUiStore((s) => s.setScene)
  const setQuizOpen = useUiStore((s) => s.setQuizOpen)
  const setLibraryTab = useUiStore((s) => s.setLibraryTab)
  const setChoiceDismissedId = useUiStore((s) => s.setChoiceDismissedId)
  const { firstJourney, firstAction, tips } = journeyGuidance(g, today)

  const navigate = (id: string, trigger?: HTMLButtonElement) => {
    if (id === 'finish') { act({ type: 'JOURNEY_DISMISS' }); return }
    if (id === 'quiz') {
      trigger?.focus({ preventScroll: true })
      setQuizOpen(true)
      return
    }
    if (id === 'encounter') { setChoiceDismissedId(null); return }
    if (id === 'market') { setScene('market'); return }
    if (id === 'quota') { setScene('hall'); return }
    if (id === 'commission') { setScene('library'); setLibraryTab('commission'); return }
    const target = id === 'time' ? 'journey-actions' : id === 'global' ? 'journey-global' : 'journey-fields'
    document.getElementById(target)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    document.getElementById(target)?.focus({ preventScroll: true })
  }
  return <JourneyGuidance firstJourney={firstJourney} tips={tips} onFirstAction={(trigger) => navigate(firstAction, trigger)} onSkip={() => act({ type: 'JOURNEY_DISMISS' })} onTipAction={navigate} />
}
