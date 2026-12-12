import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { MouseEvent } from 'react'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { LogIcon, Sprite } from './ui'

// 从新增日志派生事件提示；多标签页横幅见 save.md §3.6。
// 进出场动效（motion-pack.md §3.3/3.4）：弹性进场/快速退场，负向轻脉冲一次、金色调常驻微光；
// reduced-motion 时纯淡入淡出、无位移无微光。
// 单栏提示在正文中占位，排在导航与灵田操作之后；双栏提示借用右侧手记的宽度。
export function EventToasts() {
  const toasts = useUiStore((s) => s.toasts)
  const dismiss = useUiStore((s) => s.dismissToast)
  const reduce = useReducedMotion()
  return (
    <div role="status" aria-live="polite" aria-atomic="false" className="lg:pointer-events-none lg:sticky lg:top-4 lg:z-30 lg:h-0">
      <div className="mb-5 flex flex-col gap-2 empty:mb-0 lg:absolute lg:left-full lg:ml-5 lg:mb-0 lg:w-72">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: 16 }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: reduce ? 0 : 8, transition: { duration: 0.2 } }}
              transition={reduce ? { duration: 0.15 } : { type: 'spring', stiffness: 260, damping: 24 }}
              className={`flex items-center gap-3 rounded-xl border bg-gray-50 px-3 py-1 shadow-lg lg:items-start lg:px-4 lg:py-3 ${
                t.tone === 'bad' ? 'border-error-200 fx-pulse-error' : t.tone === 'gold' ? 'border-gold fx-glow-gold' : 'border-success-200'
              }`}
            >
              {t.evPos ? (
                <Sprite sheet={t.evSheet ?? 'event-icons-sheet.webp'} cols={5} rows={t.evSheet ? 1 : 2} col={t.evPos[0]} row={t.evPos[1]} size={22} className="mt-0.5" />
              ) : (
                <LogIcon icon={t.icon} title={t.title} size={22} className="text-lg leading-none mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-gray-700 leading-snug">{t.title}</div>
                {t.text && <div className="mt-0.5 text-xs leading-snug text-gray-500">{t.text}</div>}
              </div>
              <button onClick={() => dismiss(t.id)} aria-label="关闭提示" className="pointer-events-auto min-h-11 min-w-11 text-xs text-gray-500 hover:text-gray-600">×</button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

export function TabBanner({ embedded = false }: { embedded?: boolean }) {
  const show = useGameStore((s) => s.tabBanner)
  const hide = useGameStore((s) => s.hideTabBanner)
  const reload = useGameStore((s) => s.reloadFromDisk)
  if (!show) return null

  const resolve = (event: MouseEvent<HTMLButtonElement>, action: () => void) => {
    const closeButton = event.currentTarget.closest('[role="dialog"]')?.querySelector<HTMLButtonElement>('button')
    action()
    // 嵌入答题界面的横幅收起后，焦点返回弹层，避免落到背后的页面。
    if (!useGameStore.getState().tabBanner) closeButton?.focus()
  }

  return (
    <div className={`flex flex-wrap items-center gap-2 border-warning-200 bg-warning-50 px-4 py-2.5 text-sm text-gray-700 ${embedded ? 'mb-4 rounded-xl border' : 'fixed inset-x-0 top-0 z-[70] border-b'}`}>
      <span role="alert">⚠ 检测到其他标签页更新了存档</span>
      <div className="ml-auto flex flex-wrap gap-2">
        <button onClick={(event) => resolve(event, reload)} className="min-h-11 rounded-lg bg-primary-500 px-3 text-xs text-gray-50">
          载入最新存档
        </button>
        <button onClick={(event) => resolve(event, hide)} className="min-h-11 rounded-lg border border-gray-300 px-3 text-xs">
          留在此页继续（之后会覆盖）
        </button>
      </div>
    </div>
  )
}
