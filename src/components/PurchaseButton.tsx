import { useState } from 'react'
import { CHARMS, HERB_BY_ID, REALM_NAMES, SCROLL_PRICE } from '../game/constants'
import { charmUsed, scrollUnneeded, seedPrice } from '../game/economy'
import { spendingPreview } from '../game/storyLetters'
import type { GameAction, GameState } from '../game/types'
import { useGameStore } from '../stores/useGameStore'
import { Btn, ConfirmOverlay } from './ui'

type Purchase = Extract<GameAction, { type: 'BUY_SEED' | 'BUY_SCROLL' | 'BUY_CHARM' }>

function product(g: GameState, action: Purchase) {
  switch (action.type) {
    case 'BUY_SEED': {
      const h = HERB_BY_ID[action.herb]
      return {
        name: `${h.name}种`, price: seedPrice(g, h.id),
        locked: g.realm < h.realm ? `需${REALM_NAMES[h.realm]}才可播种，当前境界无法使用。` : '',
      }
    }
    case 'BUY_SCROLL':
      return { name: '功法残卷', price: SCROLL_PRICE, unavailable: scrollUnneeded(g) }
    case 'BUY_CHARM': {
      const charm = CHARMS[action.kind]
      const used = charmUsed(g, action.kind)
      return {
        name: charm.name, price: charm.price, unavailable: used,
        label: used ? (action.kind === 'infusion' ? '明日生效' : '今日已浇灌') : '购买',
      }
    }
  }
}

// 田间补种和坊市同价，购买不代为播种或交付。风险合在一个确认框中，取消留在原商品。
export default function PurchaseButton({ action, onSeedBought }: { action: Purchase; onSeedBought?: () => void }) {
  const g = useGameStore(s => s.game)
  const act = useGameStore(s => s.act)
  const [confirm, setConfirm] = useState(false)
  const { name, price, locked, unavailable, label } = product(g, action)
  const { stones, feeName, feeGap, feeRisk } = spendingPreview(g, price)
  const disabled = unavailable || stones < 0
  const canDeliver = action.type === 'BUY_SCROLL' && g.commissions.active?.reward.kind === 'qi' && !disabled && !feeGap
  const warning = stones < 0 ? `还差 ${-stones} 灵石才能购买`
    : feeGap ? `购买后${feeName}还差 ${feeGap} 灵石` : ''

  function buy() {
    setConfirm(false)
    if (act(action).ok) onSeedBought?.()
  }

  return (
    <>
      <Btn
        className="!min-h-11 !px-3"
        variant={onSeedBought ? 'secondary' : 'primary'}
        disabled={disabled}
        aria-description={!unavailable && warning ? warning : undefined}
        onClick={() => (locked || feeRisk ? setConfirm(true) : buy())}
      >
        {onSeedBought ? `购买种子 · ${price} 灵石` : label ?? '购买'}
      </Btn>
      {!unavailable && warning && <span className="basis-full text-xs leading-5 text-warning-500">{warning}</span>}
      {canDeliver && <span className="basis-full text-xs leading-5 text-primary-800">购后余 {stones} 灵石，够付送达费</span>}
      {confirm && !disabled && (
        <ConfirmOverlay
          title="确认购买"
          body={`购买${name}需 ${price} 灵石，余 ${stones} 灵石。${locked ?? ''}${feeGap ? `${feeName}还差 ${feeGap} 灵石。` : ''}`}
          confirmText="仍要购买"
          onConfirm={buy}
          onCancel={() => setConfirm(false)}
        />
      )}
    </>
  )
}
