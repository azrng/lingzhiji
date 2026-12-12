import { useRef, type ReactNode } from 'react'
import { assetUrl } from '../assetUrl'
import { useModalFocus } from './ui'

// 初次离线打开时装饰图可能尚未缓存，保留底色与题目，避免破图遮住文字。
export function QuizPaper({ className = '' }: { className?: string }) {
  return <img src={assetUrl('quiz-paper-texture.webp')} alt="" aria-hidden onError={event => { event.currentTarget.hidden = true }}
    className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} />
}

export function QuizFrame({ name, title = name, caption = '青云宗 · 藏经阁', centered = false, onClose, children }: {
  name: string
  title?: string
  caption?: string
  centered?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalFocus(dialogRef, onClose)
  return (
    <div ref={dialogRef} data-game-modal tabIndex={-1} role="dialog" aria-modal="true" aria-label={name}
      onKeyDown={(event) => {
        // 长按提交后焦点会移到下一题或选项，屏蔽浏览器随后产生的连续点击。
        if (event.key === 'Enter' && event.repeat) event.preventDefault()
      }}
      className="fixed inset-0 z-50 overflow-y-auto">
      <div className="fixed inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${assetUrl('scene-library.webp')})` }} aria-hidden />
      <div className="fixed inset-0 bg-gray-900/45" aria-hidden />
      <div className="relative max-w-3xl mx-auto min-h-full flex flex-col justify-center px-4 py-3 sm:px-6 sm:py-8">
        <div className="rounded-t-3xl bg-primary-800 px-4 py-3 sm:px-8 sm:py-5 flex items-center justify-between gap-2 sm:gap-4 text-gray-50">
          <div>
            <p className="text-xs tracking-widest text-primary-200">{caption}</p>
            <h2 className="mt-1 font-serif text-lg tracking-wide sm:text-2xl sm:tracking-widest">{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={`关闭${name}`} className="rounded-full border border-primary-300 text-gray-50 hover:bg-primary-700 text-2xl leading-none min-w-11 min-h-11">×</button>
        </div>
        <div className={`rounded-b-3xl bg-gray-50/95 px-4 py-4 sm:px-8 sm:py-8 shadow-lg${centered ? '' : ' flex-1'}`}>{children}</div>
      </div>
    </div>
  )
}
