// 游戏状态 store：持有 GameState，动作统一经 engine.dispatch（纯函数），
// 成功后同步持久化（save.md：每次有效状态变化即存档）。
// 多标签检测结合 storage 事件和轮询。写入时比较本页最后确认的原始存档。
import { create } from 'zustand'
import { syncRealDay } from '../game/clock'
import { createInitialState, dispatch } from '../game/engine'
import { SAVE_KEY, importCode, load, persist } from '../game/save'
import type { CharacterId, GameAction, GameState, LogEntry } from '../game/types'
import { useUiStore } from './useUiStore'

// 跨日同步新增的日志差量（供 toast）：sync 后日志中位于旧日志队首之前的条目。
// GameScreen 挂载时才建立 toast 基线，「刷新进入」的晨露等同步通知需在此显式入队（real-day.md §5）
function freshLogEntries(before: LogEntry[], after: LogEntry[]): LogEntry[] {
  if (!before.length) return after
  const idx = after.findIndex((e) => JSON.stringify(e) === JSON.stringify(before[0]))
  return idx > 0 ? after.slice(0, idx) : []
}

interface GameStore {
  game: GameState
  loadRevision: number
  started: boolean
  saveConflict: boolean
  saveError: string | null

  startNew: (characterId?: CharacterId, expected?: string | null) => StoreResult
  continueSaved: () => StoreResult
  importSaved: (code: string, expected?: string | null) => StoreResult
  act: (action: GameAction) => StoreResult
  saveDebugState: (state: GameState) => StoreResult
  keepLocalProgress: () => StoreResult
  reloadFromDisk: () => StoreResult
}

type StoreResult = { ok: boolean; reason?: string }
const SAVE_ERROR = '存档保存失败，进度暂存于本页'

function watchStorage(checkDisk: () => void) {
  if (typeof window === 'undefined') return
  window.addEventListener('storage', (e) => {
    if (e.key === SAVE_KEY || e.key === null) checkDisk()
  })
  window.setInterval(checkDisk, 3000)
}

export const useGameStore = create<GameStore>((set, get) => {
  let snapshot: string | null = null
  watchStorage(() => {
    if (!get().started || get().saveConflict) return
    try {
      if (localStorage.getItem(SAVE_KEY) !== snapshot) set({ saveConflict: true })
    } catch {
      // 访问失败时，等下一次实际读写再提示。
    }
  })

  function replaceProgress(game: GameState, saveError: string | null) {
    // 只有成功换档才清掉旧页提示。晨露等本次载入新增的提示随后正常入队。
    if (get().started) useUiStore.setState({ toasts: [], flash: null, choiceDismissedId: null })
    set({ game, started: true, saveConflict: false, saveError, loadRevision: get().loadRevision + 1 })
  }

  function saveGame(game: GameState, expected = snapshot, mode: 'play' | 'new' | 'import' = 'play'): StoreResult {
    if (get().saveConflict) return { ok: false, reason: 'SAVE_CHANGED' }
    const saved = persist(game, undefined, expected)
    if (!saved.ok && saved.reason === 'SAVE_CHANGED') {
      if (get().started) set({ saveConflict: true })
      return saved
    }
    if (!saved.ok && mode === 'import') return saved
    if (saved.ok) snapshot = saved.raw
    const saveError = saved.ok ? null : SAVE_ERROR
    if (mode === 'play') set({ game, started: true, saveError })
    else replaceProgress(game, saveError)
    return { ok: true }
  }

  function loadCurrent(): StoreResult {
    const loaded = load()
    if (!loaded.ok || !loaded.state || loaded.raw === undefined) return { ok: false, reason: loaded.reason }
    const { state, changed } = syncRealDay(loaded.state, Date.now())
    let raw = loaded.raw
    let saveError = null
    if (changed) {
      const saved = persist(state, undefined, raw)
      if (!saved.ok && saved.reason === 'SAVE_CHANGED') return saved
      if (saved.ok) raw = saved.raw
      else saveError = SAVE_ERROR
    }
    snapshot = raw
    replaceProgress(state, saveError)
    if (changed) useUiStore.getState().pushToasts(freshLogEntries(loaded.state.log, state.log))
    return { ok: true }
  }

  return {
    game: createInitialState(1),
    loadRevision: 0,
    started: false,
    saveConflict: false,
    saveError: null,

    startNew: (characterId, expected) => {
      const game = { ...createInitialState(Date.now() >>> 0, Date.now()), characterId: characterId ?? get().game.characterId }
      return saveGame(game, expected, 'new')
    },

    continueSaved: loadCurrent,
    reloadFromDisk: loadCurrent,

    importSaved: (code, expected) => {
      const result = importCode(code)
      if (!result.ok || !result.state) return { ok: false, reason: result.reason }
      // 导入后同样同步现实日；必须先写入成功再切换游戏，保存失败时保留当前页面和旧存档。
      const { state, changed } = syncRealDay(result.state, Date.now())
      const saved = saveGame(state, expected, 'import')
      if (!saved.ok) return saved
      if (changed) {
        // 与 continueSaved 同理：换档后 toast 基线重建，跨日日志（晨露等）显式入队
        useUiStore.getState().pushToasts(freshLogEntries(result.state.log, state.log))
      }
      return saved
    },

    act: (action) => {
      if (get().saveConflict) return { ok: false, reason: 'SAVE_CHANGED' }
      // dispatch 前同步现实日（real-day.md §3.1）：跨日时发晨露、漏签检查、重置当日游戏日计数；
      // 同步结果独立于动作成败——动作失败也保留跨日同步（现实世界已经跨日，进度不该回退）
      const { state: base, changed } = syncRealDay(get().game, Date.now())
      const r = dispatch(base, action)
      if (!r.ok && !changed) return { ok: false, reason: r.reason }
      const next = r.ok ? r.state : base
      const saved = saveGame(next)
      return saved.ok ? { ok: r.ok, reason: r.reason } : saved
    },

    saveDebugState: (state) => saveGame(state),

    keepLocalProgress: () => {
      try {
        snapshot = localStorage.getItem(SAVE_KEY)
      } catch {
        return { ok: false, reason: 'SAVE_FAILED' }
      }
      set({ saveConflict: false })
      return { ok: true }
    },
  }
})
