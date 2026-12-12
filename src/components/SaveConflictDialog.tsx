import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useGameStore } from '../stores/useGameStore'
import { Btn, Modal } from './ui'

export default function SaveConflictDialog() {
  const reload = useGameStore((s) => s.reloadFromDisk)
  const keepLocal = useGameStore((s) => s.keepLocalProgress)
  const [error, setError] = useState<string | null>(null)

  // 确认框挂在页面根部。存档选择也挂到最后，保证键盘焦点顺序与视觉层级一致。
  return createPortal(
    <div className="relative z-[70]">
      <Modal title="其他标签页的存档已更新">
        <p id="save-conflict-note" className="text-sm leading-6 text-gray-700">请先选择要继续的进度。留在此页时，下次保存会覆盖浏览器里的存档。</p>
        {error && <p role="alert" className="mt-3 text-sm text-error-500">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Btn className="!min-h-11" onClick={() => {
            const result = reload()
            if (result.ok) return
            setError(result.reason === 'SAVE_CHANGED' ? '存档又有更新，请重试。' : '当前存档无法载入，可以留在此页继续。')
          }}>载入最新存档</Btn>
          <Btn variant="secondary" className="!min-h-11" aria-describedby="save-conflict-note" onClick={() => {
            if (!keepLocal().ok) setError('暂时无法读取浏览器存档，请重试。')
          }}>留在此页继续</Btn>
        </div>
      </Modal>
    </div>,
    document.body,
  )
}
