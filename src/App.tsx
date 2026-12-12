import { useEffect, useState, type ComponentType } from 'react'
import { installSfxClick } from './audio'
import StartScreen, { type EntryRequest } from './screens/StartScreen'

// 首次加载时页面可能尚未受工作线程控制。只补缓存已经加载过的资源，选角页不提前拉词库。
function cacheLoadedAssets() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  void navigator.serviceWorker.ready.then(({ active }) => {
    const urls = performance.getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((url) => url.startsWith(location.origin + import.meta.env.BASE_URL) && /\.(js|css|webp|woff2|svg|png|mp3)$/.test(url))
    active?.postMessage({ type: 'CACHE_LOADED', urls: [...new Set(urls)] })
  }).catch(() => {})
}

export default function App() {
  const [Screen, setScreen] = useState<ComponentType>()

  useEffect(() => {
    installSfxClick()
    cacheLoadedAssets()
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
    if (result.ok) {
      setScreen(() => runtime.default)
      cacheLoadedAssets()
    }
    return result
  }

  return Screen ? <Screen /> : <StartScreen onEnter={enterGame} />
}
