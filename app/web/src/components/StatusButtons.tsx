import { useState } from 'react'
import { t } from '../lib/i18n'
import { displayName } from '../lib/names'
import { countParts, isFarming, type WithParts } from '../lib/parts'
import { progress, useProgress } from '../lib/progress'
import { PartsDialog } from './PartsDialog'

/**
 * "Tenho" e "Mestrado" de um item. Mestrado implica ter.
 * An item built from parts asks which ones the player has; with only some, it shows as Farming.
 */
export function StatusButtons({ item }: { item: WithParts }) {
  const [asking, setAsking] = useState(false)
  const p = useProgress()
  const id = item.unique_name
  const status = p.items[id]
  const farming = isFarming(p, item)
  const { done, total } = countParts(p, item)
  const name = displayName(item)
  return (
    <div className="status-buttons">
      <button
        className={farming ? 'status owned farming' : 'status owned'}
        aria-pressed={status !== undefined}
        aria-haspopup={!status && total > 0 ? 'dialog' : undefined}
        aria-label={farming ? t(`Farmando ${name}: ${done} de ${total} partes`, `Farming ${name}: ${done} of ${total} parts`) : `${t('Tenho', 'Owned:')} ${name}`}
        onClick={(e) => {
          e.stopPropagation()
          if (!status && total > 0) setAsking(true)
          else progress.setItem(id, status ? null : 'owned')
        }}
      >
        {farming ? t('Farmando', 'Farming') : t('Tenho', 'Owned')}
      </button>
      <button
        className="status mastered"
        aria-pressed={status === 'mastered'}
        aria-label={`${t('Mestrei', 'Mastered:')} ${name}`}
        onClick={(e) => {
          e.stopPropagation()
          progress.setItem(id, status === 'mastered' ? 'owned' : 'mastered')
        }}
      >
        {t('Mestrado', 'Mastered')}
      </button>
      {asking && <PartsDialog item={item} onClose={() => setAsking(false)} />}
    </div>
  )
}
