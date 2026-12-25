import type { ReactNode } from 'react'
import { t, tr, type Text } from '../lib/i18n'
import { displayName } from '../lib/names'
import { modDrain, modText } from '../lib/stats'
import type { Mod } from '../types'
import { PolarityIcon } from './Icons'

const TYPE_LABEL: Record<string, Text> = {
  WARFRAME: ['Warframe', 'Warframe'],
  AURA: ['Aura', 'Aura'],
  PRIMARY: ['Primária', 'Primary'],
  SECONDARY: ['Secundária', 'Secondary'],
  MELEE: ['Corpo a corpo', 'Melee'],
}

export function Pips({ rank, max }: { rank: number; max: number }) {
  return (
    <span className="pips" aria-label={`Rank ${rank} ${t('de', 'of')} ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i < rank ? 'on' : ''} />
      ))}
    </span>
  )
}

type Props = {
  mod: Mod
  /** Rank mostrado (padrão: o máximo). */
  rank?: number
  /** Dreno mostrado (padrão: o do rank, sem polaridade de slot). */
  drain?: number
  /** `match` / `mismatch`: polaridade do slot igual ou diferente. */
  drainState?: '' | 'match' | 'mismatch'
  compact?: boolean
  used?: boolean
  onPick?: (mod: Mod) => void
}

/**
 * Card de mod no formato do jogo: arte oficial ao fundo, moldura na cor da raridade,
 * dreno e polaridade no canto, nome e efeito centralizados, rank e tipo embaixo.
 */
export function ModCard({ mod, rank, drain, drainState = '', compact, used, onPick }: Props) {
  const r = rank ?? mod.fusion_limit
  const d = drain ?? modDrain(mod, r)
  const className = [
    'mod-card',
    `rarity-${mod.rarity ?? 'common'}`,
    compact ? 'compact' : '',
    used ? 'used' : '',
  ].join(' ')
  const content: ReactNode = (
    <>
      <span className="art">{mod.image && <img src={mod.image} alt="" loading="lazy" draggable={false} />}</span>
      <span className={`drain ${d < 0 ? 'bonus' : drainState}`}>
        {d < 0 ? `+${-d}` : d}
        <PolarityIcon polarity={mod.polarity} size={compact ? 12 : 14} />
      </span>
      <span className="body">
        <span className="name">{displayName(mod)}</span>
        <span className="lines">
          {modText(mod, r).map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </span>
      </span>
      <span className="foot">
        <Pips rank={r} max={mod.fusion_limit} />
        <span className="type">
          {mod.is_exilus ? 'Exilus · ' : ''}
          {mod.is_augment ? 'Augment · ' : ''}
          {TYPE_LABEL[mod.type ?? ''] ? tr(TYPE_LABEL[mod.type ?? '']) : mod.type}
        </span>
      </span>
    </>
  )
  if (!onPick) return <span className={className}>{content}</span>
  return (
    <button
      type="button"
      className={className}
      onClick={() => onPick(mod)}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/mod', mod.unique_name)
        e.dataTransfer.effectAllowed = 'copy'
      }}
      title={used ? t('Já equipado', 'Already equipped') : t('Clique ou arraste para um slot', 'Click or drag to a slot')}
    >
      {content}
    </button>
  )
}
