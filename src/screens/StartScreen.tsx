import { useState, type KeyboardEvent } from 'react'
import { assetUrl } from '../assetUrl'
import { characters } from '../game/characters'
import { readStoredSave } from '../game/saveStorage'
import type { CharacterId } from '../game/types'
import { REASON_TEXT } from '../components/reasonText'
import { Btn, ConfirmOverlay, Modal } from '../components/ui'

export type EntryRequest =
  | { kind: 'new'; characterId: CharacterId; previousSave: string | null }
  | { kind: 'continue' }
  | { kind: 'import'; code: string; previousSave: string | null }

// 启动页负责选择本局形象；所选立绘会同步到游戏中的弟子头像与结算画面。
export default function StartScreen({ onEnter }: {
  onEnter: (request: EntryRequest) => Promise<{ ok: boolean; reason?: string }>
}) {
  // 默认选中上次选择的形象：从现有存档读 characterId（开始修行时写入），无档或角色已下线回落首卡
  const [characterId, setCharacter] = useState(() => {
    try {
      const raw = readStoredSave()
      const saved: string | null | undefined = raw ? JSON.parse(raw)?.game?.characterId : undefined
      return characters.find((c) => c.id === saved)?.id ?? characters[0].id
    } catch {
      // 存档损坏或浏览器禁用存储时回落首卡，与下方 hasSave 的防御口径一致
      return characters[0].id
    }
  })
  const [importOpen, setImportOpen] = useState(false)
  const [code, setCode] = useState('')
  const [entryError, setEntryError] = useState('')
  const [entryKind, setEntryKind] = useState<EntryRequest['kind'] | null>(null)
  const [pending, setPending] = useState(false)
  // 覆盖确认（游戏内弹窗替代原生 confirm）：开始新修行 / 导入存档都会覆盖现有档
  const [confirmStart, setConfirmStart] = useState<string | null>(null)
  const [confirmImport, setConfirmImport] = useState<string | null>(null)
  const hasSave = readStoredSave() !== null
  const selected = characters.find((character) => character.id === characterId) ?? characters[0]

  // WebKit 的原生单选组在首尾不循环。保留原生控件，统一四个方向键的行为。
  const moveCharacter = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const current = event.target
    if (!(current instanceof HTMLInputElement) || current.name !== 'character') return
    const previous = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
    if (!previous && event.key !== 'ArrowRight' && event.key !== 'ArrowDown') return
    const radios = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>('input[name="character"]'))
    const index = radios.indexOf(current)
    if (index < 0) return
    event.preventDefault()
    const next = radios[(index + (previous ? -1 : 1) + radios.length) % radios.length]
    next.focus()
    next.click()
  }

  const enter = async (request: EntryRequest) => {
    if (pending) return
    setEntryKind(request.kind)
    setPending(true)
    setEntryError('')
    try {
      const { ok, reason } = await onEnter(request)
      if (ok) return
      if (reason === 'GAME_LOAD_FAILED') {
        setEntryError('游戏资源加载失败。请检查网络后重试，若仍失败请刷新页面。')
      } else if (reason === 'SAVE_CHANGED') {
        setEntryError('存档已有更新，请核对后重新操作。')
      } else if (request.kind === 'import') {
        setEntryError(reason === 'SAVE_FAILED'
          ? '保存失败，请检查浏览器存储并保留存档码。原存档未被覆盖。'
          : `${REASON_TEXT[reason ?? 'BAD_SHAPE'] ?? '存档码无效'}，原存档未被覆盖。`)
      } else {
        setEntryError(`${REASON_TEXT[reason ?? 'NO_SAVE'] ?? '存档无法读取'}。可开始新修行，或导入之前导出的存档码。`)
      }
    } finally {
      setPending(false)
    }
  }
  const closeImport = () => { setImportOpen(false); setEntryError('') }
  const continueButton = (variant: 'primary' | 'secondary', className = '') => (
    <Btn variant={variant} aria-disabled={pending} onClick={() => void enter({ kind: 'continue' })}
      className={`!min-h-12 !px-5 !py-2.5 aria-disabled:opacity-60 ${className}`}>继续修行</Btn>
  )
  const entryFeedback = !importOpen && (
    <>
      {pending && <p role="status" className="mt-3 text-center text-sm text-gray-600">正在进入灵田…</p>}
      {entryError && <p role="alert" className="mt-3 text-center text-sm text-error-500">{entryError}</p>}
    </>
  )
  const resumeFeedback = hasSave && entryKind === 'continue'

  return (
    <main className="relative min-h-screen overflow-hidden bg-primary-100 text-gray-800">
      <img src={assetUrl('environment-spirit-field.svg')} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-primary-50/80 via-gray-100/50 to-primary-100/55" />
      <div className="relative mx-auto flex min-h-screen max-w-7xl items-center px-5 py-8 sm:px-8 lg:px-12">
        <section className="grid w-full overflow-hidden rounded-[2rem] border border-white/75 bg-gray-50/90 shadow-[0_28px_90px_rgba(42,69,57,.2)] backdrop-blur-sm lg:min-h-[650px] lg:grid-cols-[.92fr_1.08fr]">
          <div className="relative flex min-h-[330px] flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-primary-50 to-primary-200 px-8 pt-10 lg:min-h-full">
            <div aria-hidden="true" className="absolute -left-12 top-12 h-52 w-52 rounded-full border border-white/60" />
            <div aria-hidden="true" className="absolute -right-16 bottom-10 h-64 w-64 rounded-full border border-white/50" />
            <span className="relative z-10 rounded-full border border-primary-200 bg-white/55 px-4 py-1 text-xs tracking-[.24em] text-primary-700">青云宗 · 灵植堂</span>
            {selected.image ? (
              <img key={selected.id} src={selected.image} alt={selected.name} fetchPriority="high" className="relative z-10 my-1 h-[270px] max-w-full object-contain drop-shadow-[0_16px_12px_rgba(45,69,55,.16)] sm:h-[320px] lg:h-[390px]" />
            ) : (
              // 立绘未交付的过渡态：预览区放大徽记占位（T37），交付后随 characters.ts 点亮
              <span key={selected.id} aria-hidden="true" className="relative z-10 my-1 flex h-[270px] w-full items-center justify-center text-8xl drop-shadow-[0_16px_12px_rgba(45,69,55,.16)] sm:h-[320px] lg:h-[390px]">{selected.emblem}</span>
            )}
            <div className="relative z-10 mb-8 text-center">
              <div className="font-serif text-2xl tracking-[.16em] text-primary-800">{selected.name}</div>
              <div className="mt-1 text-sm tracking-[.18em] text-gray-600">{selected.role}</div>
              <div className="mt-1 max-w-xs text-sm text-gray-600">{selected.description}</div>
            </div>
          </div>

          <div className="flex flex-col justify-center px-6 py-9 sm:px-10 lg:px-14 lg:py-12">
            <div className="text-xs tracking-[.38em] text-gold-ink">LINGZHIJI</div>
            <h1 className="mt-2 font-serif text-5xl font-bold tracking-[.12em] text-info-600 sm:text-6xl">灵植记</h1>
            <p className="mt-3 text-sm tracking-[.2em] text-gray-500">修仙种田&nbsp; × &nbsp;背单词</p>
            {hasSave && (
              <div className="mt-5 lg:hidden">
                {continueButton('primary', 'w-full')}
                {resumeFeedback && entryFeedback}
              </div>
            )}
            <div className="mt-8 border-l-2 border-gold pl-4 text-sm leading-7 text-gray-700">
              <p>外门试炼已过，执事为你留了三块下品灵田。</p>
              <p className="text-info-600">「每月灵草定额，少不了你的。其余收成，自去坊市处置。」</p>
            </div>

            <div className="mt-8 flex items-end justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl text-gray-800">选一位同行的弟子</h2>
                <p className="mt-1 text-sm text-gray-500">修行路上，就以这副形象示人</p>
              </div>
              <span className="mb-1 text-xs tracking-wider text-gray-500">选择形象</span>
            </div>
            <div role="radiogroup" aria-label="选择人物形象" onKeyDown={moveCharacter} className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              {characters.map((character) => {
                const active = character.id === selected.id
                return (
                  <label
                    key={character.id}
                    className={`group relative min-h-[150px] cursor-pointer rounded-2xl border p-2 text-left transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500 has-[:focus-visible]:ring-offset-2 sm:p-3 ${active ? 'border-primary-500 bg-primary-50 shadow-md' : 'border-gray-200 bg-white/70 hover:border-primary-300 hover:bg-white'}`}
                  >
                    <input type="radio" name="character" value={character.id} checked={active} disabled={pending} onChange={() => setCharacter(character.id)}
                      className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
                    <span className={`flex h-[82px] items-start justify-center overflow-hidden rounded-xl bg-gradient-to-br ${character.tone}`}>
                      {character.image ? (
                        <img src={character.thumbnail ?? character.image} alt="" aria-hidden="true" loading="lazy" decoding="async" className={`max-w-none shrink-0 transition-transform group-hover:scale-[1.03] ${character.thumbnail ? 'h-full w-[140px] object-cover' : 'h-[210px] object-contain'}`} />
                      ) : (
                        // 立绘未交付（T37 过渡态）：emoji 徽记兜底，PNG 填回 characters.ts 即点亮
                        <span aria-hidden="true" className="flex h-full w-full items-center justify-center text-4xl transition-transform group-hover:scale-110">{character.emblem}</span>
                      )}
                    </span>
                    <span className="mt-2 block text-center text-xs font-medium leading-5 text-gray-800 sm:text-sm">{character.name}</span>
                    <span className="block text-center text-[11px] text-gray-500">{character.role}</span>
                  </label>
                )
              })}
            </div>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Btn disabled={pending} onClick={() => {
                const previousSave = readStoredSave()
                if (previousSave !== null) { setConfirmStart(previousSave); return }
                void enter({ kind: 'new', characterId, previousSave })
              }} className="!min-h-12 !flex-1 !px-8 !py-2.5">以此形象开始修行</Btn>
              {hasSave && continueButton('secondary', 'hidden lg:inline-block')}
            </div>
            {hasSave && <p className="mt-3 hidden text-center text-xs text-gray-500 lg:block">继续修行将使用已有存档中的形象</p>}
            {resumeFeedback ? <div className="hidden lg:block">{entryFeedback}</div> : entryFeedback}
            <button type="button" disabled={pending} onClick={() => { setImportOpen(true); setEntryError('') }} className="mt-3 min-h-11 self-center px-4 text-sm text-primary-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-primary-600 disabled:opacity-50">导入存档码</button>
          </div>
        </section>
      </div>
      {importOpen && (
        <Modal title="导入存档" onClose={pending ? undefined : closeImport} wide>
          <p className="text-sm leading-6 text-gray-700">粘贴之前导出的存档码。导入成功后会覆盖此浏览器中的现有存档。</p>
          <label htmlFor="start-save-code" className="mt-4 block text-sm text-gray-700">存档码</label>
          <textarea id="start-save-code" value={code} readOnly={pending} onChange={(e) => { setCode(e.target.value); setEntryError('') }} placeholder="粘贴灵植记存档码" className="mt-2 h-28 w-full rounded-lg border border-gray-300 bg-gray-100 p-3 text-sm" />
          {pending && <p role="status" className="mt-2 text-sm text-gray-600">正在载入存档…</p>}
          {entryError && <p role="alert" className="mt-2 text-sm text-error-500">{entryError}</p>}
          <div className="mt-4 flex flex-wrap justify-end gap-3">
            <Btn variant="secondary" disabled={pending} onClick={closeImport}>取消</Btn>
            <Btn disabled={pending || !code.trim()} onClick={() => {
              const previousSave = readStoredSave()
              if (previousSave !== null) { setConfirmImport(previousSave); return }
              void enter({ kind: 'import', code, previousSave })
            }}>导入并继续</Btn>
          </div>
        </Modal>
      )}
      {confirmStart !== null && (
        <ConfirmOverlay
          title="开始新修行"
          body="开始新修行会覆盖现有存档，确定继续吗？"
          confirmText="覆盖并开始"
          tone="danger"
          onConfirm={() => { setConfirmStart(null); void enter({ kind: 'new', characterId, previousSave: confirmStart }) }}
          onCancel={() => setConfirmStart(null)}
        />
      )}
      {confirmImport !== null && (
        <ConfirmOverlay
          title="导入存档"
          body="导入成功后会覆盖浏览器中的现有存档，确定继续吗？原存档可先导出留底。"
          confirmText="覆盖并导入"
          tone="danger"
          onConfirm={() => { setConfirmImport(null); void enter({ kind: 'import', code, previousSave: confirmImport }) }}
          onCancel={() => setConfirmImport(null)}
        />
      )}
    </main>
  )
}
