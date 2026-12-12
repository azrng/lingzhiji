import { useEffect, useState, type ComponentType } from 'react'
import { installSfxClick } from './audio'
import { readStoredSave } from './game/saveStorage'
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

    // 覆盖前核对此前看到的存档，避免覆盖其他标签页在此期间写入的进度。
    if (request.kind !== 'continue' && request.previousSave !== readStoredSave()) {
      return { ok: false, reason: 'SAVE_CHANGED' }
    }

    const store = runtime.useGameStore.getState()
    let result: { ok: boolean; reason?: string } = { ok: true }
    switch (request.kind) {
      case 'new':
        store.startNew(request.characterId)
        break
      case 'continue':
        result = store.continueSaved()
        break
      case 'import':
        result = store.importSaved(request.code)
        break
    }
    if (result.ok) setScreen(() => runtime.default)
    return result
  }

  return Screen ? <Screen /> : <StartScreen onEnter={enterGame} />
}
