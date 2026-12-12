import type { RefObject } from 'react'

// 任务堂与渡劫共用键盘规则，候选词尚未确认时不能把半个单词记入复习卡。
export function SpellingInput({ inputRef, value, onChange, onSubmit }: {
  inputRef: RefObject<HTMLInputElement | null>
  value: string
  onChange: (value: string) => void
  onSubmit: (value: string) => void
}) {
  return (
    <input
      ref={inputRef}
      aria-label="拼写英文单词"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        // 部分输入法在结束组合的那次按键只给出 229。保留原生选词和取消，避免 Escape 关闭任务堂。
        if (event.nativeEvent.isComposing || event.keyCode === 229) {
          event.stopPropagation()
          return
        }
        if (event.key !== 'Enter') return
        event.preventDefault()
        if (event.repeat || !value.trim()) return
        // 等按键结束，避免末题回车连带点掉成绩单。超时、切题或退出后的旧输入框不能再提交。
        const field = event.currentTarget
        window.setTimeout(() => { if (inputRef.current === field) onSubmit(value) }, 0)
      }}
      className="min-h-12 w-64 min-w-0 rounded-xl border border-gray-300 bg-gray-50 px-2 font-serif text-base sm:px-4 sm:text-lg sm:tracking-wide"
      placeholder="拼出英文词"
      lang="en"
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      enterKeyHint="done"
    />
  )
}
