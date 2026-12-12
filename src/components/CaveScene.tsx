import { useGameStore } from '../stores/useGameStore'
import { useUiStore, type CaveTab } from '../stores/useUiStore'
import SceneFrame from './SceneFrame'
import CodexContent from './CodexContent'
import WarehouseContent from './WarehouseContent'
import AlchemyContent from './AlchemyContent'

// 洞府场景（T72，scenes.md §2.2）：图鉴 / 仓库 / 炼丹坊三页签内嵌现有功能，逻辑零改动。
// 页签态放 uiStore 而非局部 useState：场景外的入口要「切场景 + 定位页签」（如筑基成绩单的「查看图鉴」），
// 洞府页签在场景未挂载时也需被定位。
// 页签 accessible name 用「X 页」与场景页签（「洞府场景」）区分，避免自动化定位撞车
const TABS: { id: CaveTab; label: string; desc: string }[] = [
  { id: 'codex', label: '图鉴', desc: '灵植图鉴：收集进度、灵草详情与变异记录（只读）' },
  { id: 'warehouse', label: '仓库', desc: '查看成品灵草库存与定额储备折算；出售请去坊市' },
  { id: 'alchemy', label: '炼丹坊', desc: '消耗灵草、灵石与灵气炼丹，成丹即服；不消耗行动力' },
]

export default function CaveScene() {
  const loadRevision = useGameStore((s) => s.loadRevision)
  const tab = useUiStore((s) => s.caveTab)
  const setTab = useUiStore((s) => s.setCaveTab)
  const g = useGameStore((s) => s.game)
  // 丹成可领徽记口径（DES-LINGZHIJI-ALCHEMY-001 §3.3）：成丹才亮，炼制中在悬浮提示里报剩余天数
  const brewing = g.alchemy.brewing
  const alchemyDone = brewing !== null && g.day >= brewing.doneDay

  return (
    <SceneFrame id="cave" label="洞府" sub="修炼与收藏之所">
      <div role="group" aria-label="洞府功能页签" className="bg-gray-50/95 border border-gray-50 rounded-2xl shadow-lg px-3 py-2.5 flex items-center gap-2 flex-wrap">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-label={`${t.label}页`}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            title={t.id === 'alchemy' && brewing ? (alchemyDone ? '丹成可领' : `还有 ${brewing.doneDay - g.day} 天成丹`) : t.desc}
            className={`min-h-11 px-3 py-1.5 rounded-xl text-sm font-medium border flex items-center gap-1.5 ${
              tab === t.id ? 'bg-primary-500 text-gray-50 border-primary-500' : 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-150'
            }`}
          >
            <span>{t.label}</span>
            {t.id === 'alchemy' && alchemyDone && (
              <span className="text-xs bg-gold-pale text-gold-ink border border-gold/50 rounded-full px-2 py-0.5">🔥 丹成可领</span>
            )}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {tab === 'codex' && <CodexContent />}
        {tab === 'warehouse' && <WarehouseContent />}
        {tab === 'alchemy' && <AlchemyContent key={loadRevision} />}
      </div>
    </SceneFrame>
  )
}
