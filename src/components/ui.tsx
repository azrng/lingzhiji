import { CSSProperties, HTMLAttributes, MouseEvent, ReactNode, RefObject, useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { assetUrl } from '../assetUrl'
import { HERBS } from '../game/constants'
import type { Herb } from '../game/types'

// 原型通用小组件：按钮、弹层壳、素材雪碧图、AP 点阵。
// 视觉取值全部来自 theme.css 的 token，禁止硬编码色值。

export function Btn({
  children, onClick, variant = 'primary', disabled = false, className = '', title, ...rest
}: {
  children: ReactNode
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
  variant?: 'primary' | 'secondary' | 'gold' | 'danger'
  disabled?: boolean
  className?: string
  title?: string
} & HTMLAttributes<HTMLButtonElement>) {
  const base = 'max-sm:min-h-11 px-4 py-2 rounded-lg text-sm font-medium transition-colors select-none'
  const styles = {
    primary: 'bg-primary-500 text-gray-50 hover:bg-primary-600',
    secondary: 'bg-gray-50 text-gray-700 border border-gray-600 hover:bg-gray-150',
    gold: 'bg-gold text-gray-900 hover:bg-warning-200',
    danger: 'bg-error-500 text-gray-50 hover:brightness-95',
  }[variant]
  const off = 'bg-gray-300 text-gray-500 cursor-not-allowed'
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      className={`${base} ${disabled ? off : styles} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

// 覆盖确认弹窗（替代原生 window.confirm：嵌入式 webview 对原生对话框行为不可控，且风格与游戏不符）。
// 叠加在普通弹层之上；Escape 走 useModalFocus 的 onClose=取消。
export function ConfirmOverlay({
  title, body, confirmText, cancelText = '取消', tone = 'primary', onConfirm, onCancel,
}: {
  title: string
  body: ReactNode
  confirmText: string
  cancelText?: string
  tone?: 'primary' | 'danger'
  onConfirm: () => void
  onCancel: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const bodyId = useId()
  useModalFocus(dialogRef, onCancel)
  // 场景卡片的滤镜会改变固定定位的参照物，确认框需要覆盖整个视口。
  return createPortal(
    <div className="fixed inset-0 z-[65] bg-gray-900/50 flex items-center justify-center p-4">
      <div ref={dialogRef} data-game-modal tabIndex={-1} role="alertdialog" aria-modal="true" aria-label={title} aria-describedby={bodyId} className="flex flex-col w-full max-w-md max-h-full rounded-2xl bg-gray-50 p-6 shadow-lg [@media(max-height:420px)]:py-3">
        <h3 className="font-serif text-lg text-info-600 tracking-widest">{title}</h3>
        <div id={bodyId} className="mt-3 overflow-y-auto overscroll-contain text-sm leading-relaxed text-gray-700 [@media(max-height:420px)]:mt-1 [@media(max-height:420px)]:leading-5">{body}</div>
        <div className="mt-5 flex justify-end gap-3 [@media(max-height:420px)]:mt-2">
          <Btn className="min-h-11" variant="secondary" onClick={onCancel}>{cancelText}</Btn>
          <Btn className="min-h-11" variant={tone} onClick={onConfirm}>{confirmText}</Btn>
        </div>
      </div>
    </div>,
    document.body,
  )
}

// 可关闭与强制结算弹层共用焦点约束；仅最上层响应键盘。
export function useModalFocus(dialogRef: RefObject<HTMLDivElement | null>, onClose?: () => void) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const selector = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(selector)).filter((item) => item.getClientRects().length > 0)
    ;(focusable()[0] ?? dialog).focus()
    const onKeyDown = (event: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[data-game-modal]')
      if (dialogs[dialogs.length - 1] !== dialog) return
      if (event.key === 'Escape' && closeRef.current) {
        event.preventDefault()
        closeRef.current()
      } else if (event.key === 'Tab') {
        const items = focusable()
        if (!items.length) { event.preventDefault(); dialog.focus(); return }
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
          event.preventDefault(); last.focus()
        } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
          event.preventDefault(); first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown); if (previous?.isConnected) previous.focus() }
  }, [dialogRef])
}

export function Modal({
  title, onClose, children, wide = false, footer,
}: {
  title: string
  onClose?: () => void
  children: ReactNode
  wide?: boolean
  footer?: ReactNode
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalFocus(dialogRef, onClose)

  return (
    <div className="fixed inset-0 z-40 bg-gray-900/40 flex items-center justify-center p-4">
      <div ref={dialogRef} data-game-modal tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`bg-gray-50 rounded-2xl shadow-lg w-full ${wide ? 'max-w-2xl' : 'max-w-md'} flex flex-col max-h-[88vh]`}>
        <div className={`flex items-center justify-between px-6 py-4 border-b border-gray-200 ${footer ? '[@media(max-height:420px)]:py-1' : ''}`}>
          <h3 className="font-serif text-lg text-info-600 tracking-widest">{title}</h3>
          {onClose && <button onClick={onClose} aria-label={`关闭${title}`} className="text-gray-500 hover:text-gray-700 text-xl leading-none min-w-11 min-h-11">
            ×
          </button>}
        </div>
        {/* 长预览只滚动正文，横屏仍能查看并取消确认。 */}
        <div className={`px-6 py-5 overflow-y-auto ${footer ? 'overscroll-contain [@media(max-height:420px)]:py-2' : ''}`}>{children}</div>
        {footer && <div className="shrink-0 flex flex-wrap justify-end gap-3 border-t border-gray-200 px-6 py-3 [@media(max-height:420px)]:py-1">{footer}</div>}
      </div>
    </div>
  )
}

// 素材图雪碧图裁切：sheet 为 public/assets 下的图片，按 C 列 × R 行网格定位
export function Sprite({
  sheet, cols, rows, col = 0, row = 0, size = 24, className = '',
}: {
  sheet: string
  cols: number
  rows: number
  col?: number
  row?: number
  size?: number
  className?: string
}) {
  const style: CSSProperties = {
    width: size,
    height: size,
    display: 'inline-block',
    flex: 'none',
    backgroundImage: `url(${assetUrl(sheet)})`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: `${cols * 100}% ${rows * 100}%`,
    backgroundPosition: `${cols > 1 ? (col / (cols - 1)) * 100 : 0}% ${rows > 1 ? (row / (rows - 1)) * 100 : 0}%`,
  }
  return <span className={className} style={style} />
}

// 新草补充素材点亮开关（T65 接线，T68 验收点亮）：三张重绘素材（覆盖 public/assets 同名文件）
// 透明、行序与裁切已复核，幽冥花已与坊市袋装配色对齐；可选版式优化见 roadmap-assets.md。
export const EXTRA_HERB_ASSETS_READY = true
// 杂交图集（T78 点亮）：立绘 3×2 末格留空、生长图 4 列（阶段）×5 行（草种）；复核与走查记录见 tasks/T78.md。
export const HYBRID_ASSETS_READY = true

// 灵草视觉（T56/T65）：前 6 种走 3×2 素材图集（spirit-herbs-sheet，按 HERBS 顺序定位）；
// 第 7–15 种走补充图集（spirit-herbs-extra-sheet 3×3，EXTRA_HERB_ASSETS_READY 点亮）；
// 未点亮或不在图集时走 emoji 兜底框（T23 事件 emoji 先例，素材登记 roadmap-assets.md）
export function HerbSprite({ herb, size }: { herb: Herb; size: number }) {
  const idx = HERBS.findIndex((h) => h.id === herb.id)
  if (idx >= 0 && idx < 6) {
    return <Sprite sheet="spirit-herbs-sheet.webp" cols={3} rows={2} col={idx % 3} row={Math.floor(idx / 3)} size={size} />
  }
  if (idx >= 6 && idx < 15 && EXTRA_HERB_ASSETS_READY) {
    return <Sprite sheet="spirit-herbs-extra-sheet.webp" cols={3} rows={3} col={(idx - 6) % 3} row={Math.floor((idx - 6) / 3)} size={size} />
  }
  if (idx >= 15 && HYBRID_ASSETS_READY) {
    return <Sprite sheet="spirit-herbs-hybrid-sheet.webp" cols={3} rows={2} col={(idx - 15) % 3} row={Math.floor((idx - 15) / 3)} size={size} />
  }
  return (
    <span
      className="rounded-lg bg-primary-50 border border-primary-100 inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.55) }}
      aria-hidden
    >
      {herb.emoji ?? '🌿'}
    </span>
  )
}

// 日志/徽标 emoji → 图标素材映射（roadmap-assets.md #11–#13）：
// 存档 icon 字段仍是 emoji 字符串（旧档兼容），展示层命中的三个用素材渲染，其余原样兜底
const ICON_IMG: Record<string, string> = {
  '🌅': 'icon-dew.webp',
  '🧿': 'icon-talisman.webp',
  '🕯': 'icon-daoxin-candle.webp',
}

export function LogIcon({ icon, title, size = 18, className = '' }: { icon?: string | null; title?: string; size?: number; className?: string }) {
  // 同一个 emoji 也用于其他事件，只有明确的委托和奇遇日志才替换为对应素材。
  if (title?.includes('委托')) return <img src={assetUrl('icon-commission.webp')} alt="" aria-hidden width={size} height={size} className={`flex-none ${className}`} />
  if (title && /^(奇遇|机缘待决|机缘了结) ·/.test(title)) {
    const col = icon === '✨' ? 0 : icon === '🌟' ? 1 : icon === '☄️' ? 2 : -1
    if (col >= 0) return <Sprite sheet="encounter-card-sheet.webp" cols={3} rows={1} col={col} size={size} className={className} />
  }
  const file = icon ? ICON_IMG[icon] : undefined
  if (file) return <img src={assetUrl(file)} alt="" aria-hidden width={size} height={size} className={`flex-none ${className}`} />
  return <span className={className}>{icon ?? '·'}</span>
}

// 行动力 / 灵气点阵
export function Pips({ value, cap }: { value: number; cap: number }) {
  return (
    <span className="inline-flex gap-0.5 align-middle">
      {Array.from({ length: cap }, (_, i) => (
        <span
          key={i}
          className={`w-2 h-2 rounded-full border ${i < value ? 'bg-primary-500 border-primary-600' : 'bg-transparent border-gray-300'}`}
        />
      ))}
    </span>
  )
}
