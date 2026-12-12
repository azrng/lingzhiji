import { useRef, useState } from 'react'
import { assetUrl } from '../assetUrl'
import FoundationNext from '../components/FoundationNext'
import JourneyGuidance from '../components/JourneyGuidance'
import { Btn, Sprite, useModalFocus } from '../components/ui'
import { journeyPreviewService, type PreviewPreset, type PreviewScene } from '../game/journeyPreview'

const PRESETS: { id: PreviewPreset; label: string }[] = [
  { id: 'first', label: '首轮开始' },
  { id: 'growing', label: '生长中' },
  { id: 'mature', label: '成熟待收' },
  { id: 'busy', label: '多项要事' },
  { id: 'foundation-seed', label: '筑基 · 有种' },
  { id: 'foundation-no-seed', label: '筑基 · 无种' },
  { id: 'mutants', label: '筑基 · 异株' },
  { id: 'letter', label: '五篇 · 来信' },
  { id: 'fair', label: '十封 · 花会' },
]

const SCENES: { id: PreviewScene; label: string }[] = [
  { id: 'field', label: '灵田' }, { id: 'library', label: '藏经阁' },
  { id: 'market', label: '坊市' }, { id: 'cave', label: '洞府' },
]

// 预览入口只使用内存中的模拟服务，不读取也不写入正式存档。
export default function JourneyPrototype() {
  const [state, setState] = useState(() => journeyPreviewService.create('first'))
  const [preset, setPreset] = useState<PreviewPreset>('first')
  const act = (action: string, field?: number) => setState((current) => journeyPreviewService.perform(current, action, field))
  const choose = (next: PreviewPreset) => { setPreset(next); setState(journeyPreviewService.create(next)) }
  const firstJourney = journeyPreviewService.firstJourney(state)

  return (
    <div className="game-world min-h-screen px-4 py-5 sm:px-6 lg:px-10 lg:py-7" data-season="sprout">
      <div className="relative mx-auto max-w-[1440px]">
        <aside aria-label="原型状态切换" className="mb-4 rounded-2xl border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-gray-700">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <strong>流程原型 · 模拟数据</strong>
            <span>用于评审交互，不影响正式存档。</span>
            <a href={import.meta.env.BASE_URL} className="min-h-11 inline-flex items-center text-primary-700 underline">返回正式游戏</a>
          </div>
          <div className="mt-1 flex flex-wrap gap-2">
            {PRESETS.map((item) => <button key={item.id} type="button" aria-pressed={preset === item.id} onClick={() => choose(item.id)} className={`min-h-11 rounded-xl border px-3 ${preset === item.id ? 'border-primary-700 bg-primary-700 text-gray-50' : 'border-primary-200 bg-gray-50 text-primary-800'}`}>{item.label}</button>)}
          </div>
        </aside>
        <header className="rounded-3xl border border-primary-200 bg-gray-50/95 px-5 py-4 shadow-lg">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div><span className="font-serif text-2xl tracking-widest text-primary-900">灵植记</span><span className="ml-4 text-sm text-gray-600">入宗第 {preset === 'fair' ? 38 : preset === 'letter' ? 27 : preset === 'mutants' ? 9 : 1} 月 · 第 {preset === 'busy' ? 21 : 1} 天</span></div>
            <div className="text-sm text-gray-700">{preset === 'letter' || preset === 'fair' ? '筑基圆满' : preset === 'mutants' ? '筑基后期' : preset.startsWith('foundation') ? '筑基初期' : '练气一层'}　灵石 50　灵气 {state.step === 0 ? '0' : '1'}　贡献 0</div>
          </div>
        </header>
        <nav aria-label="场景" className="my-4 flex flex-wrap gap-2">
          {SCENES.map((item) => <button key={item.id} type="button" onClick={() => act(item.id)} aria-current={state.scene === item.id ? 'page' : undefined} className={`min-h-11 rounded-xl border px-4 text-sm ${state.scene === item.id ? 'border-primary-700 bg-primary-700 text-gray-50' : 'border-primary-200 bg-gray-50/95 text-primary-800'}`}>{item.label}</button>)}
        </nav>
        {state.notice && <p role="status" className="mb-4 rounded-xl border border-primary-200 bg-gray-50/95 px-4 py-3 text-sm text-primary-800">{state.notice}</p>}
        {state.scene === 'field' ? (
          <main className="flex flex-col gap-5">
            <JourneyGuidance firstJourney={firstJourney} tips={state.tips} onFirstAction={() => act('first')} onSkip={() => act('skip')} onTipAction={act} />
            <section className="field-garden rounded-3xl border border-primary-200/80 p-4 sm:p-6">
              <p className="text-xs tracking-widest text-primary-700">青云宗 · 灵植堂</p>
              <h1 className="mt-1 font-serif text-3xl tracking-widest text-primary-900">我的灵田</h1>
              <p className="mt-1 text-sm text-gray-700">一方灵土，静待草木生长。</p>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((field) => {
                  const mature = state.matureFields.includes(field)
                  const growing = field === 1 && state.step === 2
                  return (
                    <button key={field} type="button" onClick={() => act(mature ? 'harvest' : 'plant', field)} className="min-h-56 rounded-2xl border border-primary-200 bg-gray-50/90 px-4 py-5 text-center text-primary-900 shadow-lg">
                      <span className="block text-sm">{field} 号灵田</span>
                      <span className="relative mt-3 inline-flex items-end justify-center">
                        <Sprite sheet="plot-states-sheet.webp" cols={2} rows={2} col={0} row={0} size={105} />
                        {(mature || growing) && <span className="absolute bottom-8"><Sprite sheet="spirit-herbs-growth-v2.webp" cols={4} rows={6} col={mature ? 3 : 1} row={0} size={78} /></span>}
                      </span>
                      <span className="mt-3 block text-sm">{mature ? '青灵草 · 成熟 · 点击收获' : growing ? '青灵草 · 生长中' : '空田 · 点击播种'}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          </main>
        ) : (
          <main className="rounded-3xl border border-primary-200 bg-gray-50/95 px-6 py-8 shadow-lg">
            <h1 className="font-serif text-3xl text-primary-900">{SCENES.find((item) => item.id === state.scene)?.label}</h1>
            <p className="mt-3 text-sm leading-6 text-gray-700">{state.scene === 'library' ? '在这里学习功课、查看灵植堂委托。' : state.scene === 'cave' ? '在图鉴中查看已经发现的灵植与培育记录。' : '在坊市查看灵草与种子。'}</p>
            {state.scene === 'library' && state.step === 0 && !state.skipped && <div className="mt-5"><Btn onClick={() => act('study')}>完成模拟功课</Btn></div>}
            <div className="mt-5"><Btn variant="secondary" onClick={() => act('field')}>返回灵田</Btn></div>
          </main>
        )}
      </div>
      {state.foundation && <PreviewFoundation hasHybridSeed={state.hasHybridSeed} onContinue={() => act('continue')} onCodex={() => act('codex')} />}
    </div>
  )
}

function PreviewFoundation({ hasHybridSeed, onContinue, onCodex }: { hasHybridSeed: boolean; onContinue: () => void; onCodex: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalFocus(dialogRef)
  return (
    <div ref={dialogRef} data-game-modal tabIndex={-1} role="dialog" aria-modal="true" aria-label="突破筑基" className="fixed inset-0 z-[65] overflow-y-auto bg-info-600 px-5 py-10">
      <div className="mx-auto flex min-h-full max-w-xl flex-col items-center justify-center gap-6">
        <h1 className="font-serif text-5xl tracking-widest text-gold-pale">突破筑基</h1>
        <img src={assetUrl('breakthrough-aura.webp')} alt="" className="h-32 w-full rounded-2xl object-cover" />
        <div className="w-full rounded-2xl bg-gray-50/95 p-5 text-sm leading-7 text-gray-700">本局成绩单<br />修为 520 · 渡劫成功 · 学习与种植记录</div>
        <FoundationNext hasHybridSeed={hasHybridSeed} onContinue={onContinue} onCodex={onCodex} />
      </div>
    </div>
  )
}
