// UI 状态 store：弹层开关与 toast 队列（不入档，瞬时状态）
import { create } from 'zustand'
import { playSfxForEntries } from '../audio'
import { fxForEntries } from '../fx'
import type { LogEntry } from '../game/types'

export type Toast = {
  id: number
  evPos?: [number, number]
  evSheet?: LogEntry['evSheet']
  icon?: string
  title: string
  text?: string
  tone?: 'good' | 'bad' | 'gold'
}

// 突破演出（T63）：境界名（从突破日志标题提取），组件读 game.realm 计算解锁预告
export type BreakthroughFlash = { realmName: string }

// M5 场景（scenes.md §2.1）：瞬态 UI 状态不入档，载入默认灵田
export type SceneId = 'field' | 'library' | 'market' | 'hall' | 'cave'

// 洞府功能页签（T72，scenes.md §2.2）：场景外入口要「切场景 + 定位页签」（如筑基成绩单查看图鉴），页签态入 uiStore
export type CaveTab = 'codex' | 'warehouse' | 'alchemy'

// 藏经阁功能页签（T73，scenes.md §2.2）：灵植堂委托 / 功法，定位口径同洞府
export type LibraryTab = 'commission' | 'gongfa'

interface UiStore {
  scene: SceneId
  quizOpen: boolean
  settingsOpen: boolean
  meditateOpen: boolean
  tribScreen: boolean // 渡劫全屏层开关（会话存在时自动开；终局由 TribulationScreen 判定后关）
  caveTab: CaveTab
  libraryTab: LibraryTab
  timePaused: boolean
  tutorialStep: number // 0 不显示；1-3 引导步骤
  toasts: Toast[]
  flash: BreakthroughFlash | null // 突破演出（一次一条，后者覆盖）
  choiceDismissedId: string | null // 已「暂且搁下」的挂起机缘 id（同 id 不再自动弹卡；换档/刷新自然复位）
  setScene: (v: SceneId) => void
  setQuizOpen: (v: boolean) => void
  setSettingsOpen: (v: boolean) => void
  setCaveTab: (v: CaveTab) => void
  setLibraryTab: (v: LibraryTab) => void
  setTimePaused: (v: boolean) => void
  setChoiceDismissedId: (id: string | null) => void
  setTribScreen: (v: boolean) => void
  dismissFlash: () => void
  setMeditateOpen: (v: boolean) => void
  setTutorialStep: (v: number) => void
  pushToasts: (entries: LogEntry[]) => void
  dismissToast: (id: number) => void
}

let seq = 1

// 同屏 toast 上限：入定多日等场景一次产生成批事件，超出直接截断（旧条先出队），
// 事件详情仍可在修行手记回看，避免右上层叠遮挡操作
const MAX_TOASTS = 3

export const useUiStore = create<UiStore>((set) => ({
  scene: 'field',
  quizOpen: false,
  settingsOpen: false,
  meditateOpen: false,
  tribScreen: false,
  caveTab: 'codex',
  libraryTab: 'commission',
  timePaused: false,
  tutorialStep: 0,
  toasts: [],
  flash: null,
  choiceDismissedId: null,
  setScene: (v) => set({ scene: v }),
  setQuizOpen: (v) => set({ quizOpen: v }),
  setSettingsOpen: (v) => set({ settingsOpen: v }),
  setCaveTab: (v) => set({ caveTab: v }),
  setLibraryTab: (v) => set({ libraryTab: v }),
  setTimePaused: (v) => set({ timePaused: v }),
  setChoiceDismissedId: (id) => set({ choiceDismissedId: id }),
  setTribScreen: (v) => set({ tribScreen: v }),
  dismissFlash: () => set({ flash: null }),
  setMeditateOpen: (v) => set({ meditateOpen: v }),
  setTutorialStep: (v) => set({ tutorialStep: v }),
  // 新日志条目转 toast：事件/结算/突破需要即时反馈，普通行动不弹（core-loop.md）
  pushToasts: (entries) => {
    fxForEntries(entries) // 动效在 toast 过滤之前：收获/播种等 action 类不产 toast 但有粒子/飘字（motion-pack.md §3.2）
    playSfxForEntries(entries) // 音效同口径喂全量差量：播种/收获/上品/买卖是 action 类，不产 toast 但映射表要求配音（audio-impl.md §3.4）
    const candidates = entries.filter((e) => e.kind === 'event' || e.kind === 'settle' || e.kind === 'breakthrough')
    // 突破演出（T63）：日志差量里有突破条目 → 全屏金光（境界名从标题提取，如「突破练气二层」→「练气二层」）
    const bt = entries.find((e) => e.kind === 'breakthrough')
    if (bt) {
      const realmName = bt.title.replace(/^突破/, '').trim()
      if (realmName) set({ flash: { realmName } })
    }
    const fresh = candidates.map((e) => ({
      id: seq++,
      evPos: e.evPos,
      evSheet: e.evSheet,
      icon: e.icon,
      title: e.title,
      text: e.text,
      tone: e.neg ? ('bad' as const) : e.kind === 'breakthrough' ? ('gold' as const) : ('good' as const),
    }))
    if (!fresh.length) return
    set((s) => ({ toasts: [...s.toasts, ...fresh].slice(-MAX_TOASTS) }))
    for (const t of fresh) {
      setTimeout(() => useUiStore.getState().dismissToast(t.id), 4000)
    }
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))
