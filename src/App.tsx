import { useEffect, useState, type ComponentType } from 'react'
import { installSfxClick } from './audio'
import StartScreen, { type EntryRequest } from './screens/StartScreen'

export default function App() {
  const [Screen, setScreen] = useState<ComponentType>()

  useEffect(() => {
    installSfxClick()
  }, [])

  async function enterGame(request: EntryRequest) {
    let runtime: typeof import('./screens/GameScreen')
    try {
      runtime = await import('./screens/GameScreen')
    } catch {
      return { ok: false, reason: 'GAME_LOAD_FAILED' }
    }

    const store = runtime.useGameStore.getState()
    let result: { ok: boolean; reason?: string } = { ok: true }
    switch (request.kind) {
      case 'new':
        result = store.startNew(request.characterId, request.previousSave)
        break
      case 'continue':
        result = store.continueSaved()
        break
      case 'import':
        result = store.importSaved(request.code, request.previousSave)
        break
    }
    if (result.ok) setScreen(() => runtime.default)
    return result
  }

  return Screen ? <Screen /> : <StartScreen onEnter={enterGame} />
}
