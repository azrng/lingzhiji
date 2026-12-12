import { useEffect } from 'react'
import { FIELD_CAP, HERBS, REALM_NAMES } from '../game/constants'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'

// 突破演出（T61 P1-a / T63）：全屏金光一瞬 + 境界名 + 新境界解锁预告，2.8s 自动关闭或点击跳过。
// 主成长轴的仪式时刻——减配版 MilestoneScreen（筑基结算仍走全屏成绩单，两者不冲突）
export default function BreakthroughFlash() {
  const flash = useUiStore((s) => s.flash)
  const dismissFlash = useUiStore((s) => s.dismissFlash)
  const realm = useGameStore((s) => s.game.realm)

  useEffect(() => {
    if (!flash) return
    const t = setTimeout(dismissFlash, 2800)
    return () => clearTimeout(t)
  }, [flash, dismissFlash])

  if (!flash) return null
  // 同一大境界内的晋升只提示这次新增的加成，避免再次宣告解锁灵植。
  const newRealm = flash.title === `突破${REALM_NAMES[realm]}`
  const name = flash.title.replace(/^突破/, '')
  const unlocked = HERBS.filter((h) => h.realm === realm)
  const fieldsDelta = realm > 0 ? FIELD_CAP[realm] - FIELD_CAP[realm - 1] : 0
  return (
    <div
      role="status"
      aria-label={flash.title}
      onClick={dismissFlash}
      className="fixed inset-0 z-[80] flex cursor-pointer flex-col items-center justify-center gap-4 fx-breakthrough-back"
      style={{ background: 'radial-gradient(ellipse at center, color-mix(in srgb, var(--color-gold) 26%, transparent) 0%, color-mix(in srgb, var(--color-gold) 10%, transparent) 42%, transparent 78%)' }}
    >
      <div className="fx-breakthrough-text mx-4 max-w-md rounded-3xl border border-gold bg-gold-pale px-6 py-7 text-center text-gold-ink shadow-lg">
        <p className="text-xs tracking-[0.5em]">{flash.title.startsWith('突破') ? '水到渠成' : '道心弥坚'}</p>
        <p className="mt-3 font-serif text-3xl tracking-widest sm:text-5xl">{name}</p>
        <div className="mt-4 flex flex-col items-center gap-1 text-sm leading-6">
          {newRealm ? (
            <>
              {unlocked.length > 0 && <p>解锁灵植：{unlocked.map((h) => h.name).join('、')}</p>}
              {fieldsDelta > 0 && <p>灵田上限 +{fieldsDelta}（开荒解锁）</p>}
              {realm === 8 && <p>距筑基仅一步之遥</p>}
            </>
          ) : <p>{flash.text}</p>}
        </div>
      </div>
    </div>
  )
}
