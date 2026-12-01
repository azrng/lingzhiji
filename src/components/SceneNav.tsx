import { assetUrl } from '../assetUrl'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore, type SceneId } from '../stores/useUiStore'

// 场景页签（scenes.md §2.1）：五景横向切换；页签的可见文字是「场景」语义的 accessible name
// （如「坊市场景」），避免与全局行动栏同名入口在自动化定位时撞车。月末定额清点中禁用——
// 大殿定额面板的阻塞语义不变（scenes.md §2.2）
const TABS: { id: SceneId; label: string; icon?: string }[] = [
  { id: 'field', label: '灵田' },
  { id: 'library', label: '藏经阁', icon: 'icon-nav-library.webp' },
  { id: 'market', label: '坊市', icon: 'icon-nav-market.webp' },
  { id: 'hall', label: '大殿', icon: 'icon-nav-hall.webp' },
  { id: 'cave', label: '洞府', icon: 'icon-nav-cave.webp' },
]

export default function SceneNav() {
  const scene = useUiStore((s) => s.scene)
  const setScene = useUiStore((s) => s.setScene)
  const g = useGameStore((s) => s.game)
  const quota = g.phase === 'quota'
  // 丹成可领徽记（T72，DES-LINGZHIJI-ALCHEMY-001 §3.3 口径）：成丹才亮在洞府页签上，炼制中不亮
  const brewing = g.alchemy.brewing
  const alchemyDone = brewing !== null && g.day >= brewing.doneDay
  // quota 强制大殿（scenes.md §2.2）：高亮也跟着落在大殿，避免「高亮灵田、人在大殿」的错位
  const active: SceneId = quota ? 'hall' : scene
  return (
    <nav aria-label="场景切换" className="bg-gray-50/95 border border-gray-50 rounded-2xl shadow-lg px-3 py-2.5 mb-5 flex items-center gap-2 flex-wrap">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-label={`${t.label}场景`}
          aria-current={active === t.id ? 'true' : undefined}
          disabled={quota}
          onClick={() => setScene(t.id)}
          title={quota ? '月末定额清点中，请先在大殿完成结算' : `前往${t.label}`}
          className={`min-h-11 px-3 py-1.5 rounded-xl text-sm font-medium border flex items-center gap-1.5 ${
            active === t.id ? 'bg-primary-500 text-gray-50 border-primary-500' : 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-150'
          }`}
        >
          {t.icon && <img src={assetUrl(t.icon)} alt="" aria-hidden width={20} height={20} className="flex-none" />}
          <span>{t.label}</span>
          {t.id === 'cave' && alchemyDone && (
            <span className="text-xs bg-gold-pale text-gold-ink border border-gold/50 rounded-full px-2 py-0.5">🔥 丹成可领</span>
          )}
        </button>
      ))}
      {quota && <span className="text-xs text-warning-500 ml-1">月末定额清点中 · 请在大殿完成结算</span>}
    </nav>
  )
}
