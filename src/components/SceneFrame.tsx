import type { ReactNode } from 'react'
import { assetUrl } from '../assetUrl'

// 场景画框（scenes.md §2.1）：非灵田场景的内景底图容器。淡入走 fx-scene-fade
// （theme.css，reduced-motion 直切）；面板内容自带浅色底卡，保证内景图上可读
export default function SceneFrame({ id, label, sub, children }: { id: string; label: string; sub: string; children: ReactNode }) {
  return (
    <section aria-label={`${label}场景`} className="fx-scene-fade relative overflow-hidden rounded-3xl border border-gray-50 shadow-lg flex flex-col">
      <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${assetUrl(`scene-${id}.webp`)})` }} aria-hidden />
      <div className="absolute inset-0 bg-gradient-to-b from-gray-900/55 via-gray-900/20 to-gray-900/60" aria-hidden />
      <div className="relative px-5 sm:px-7 pt-5 text-gray-50">
        <h2 className="font-serif text-xl tracking-widest drop-shadow">{label}</h2>
        <p className="mt-1 text-xs text-gray-100/90">{sub}</p>
      </div>
      <div className="relative px-4 sm:px-6 pb-6 pt-4 flex-1">{children}</div>
    </section>
  )
}
