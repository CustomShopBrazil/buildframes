import { t } from '../lib/i18n'
import { displayName } from '../lib/names'
import { countParts, type WithParts } from '../lib/parts'
import { progress, useProgress } from '../lib/progress'
import { Modal } from './Modal'
import { PartsChecklist } from './PartsList'

/** Asked before marking an item as owned: which of its parts does the player have? */
export function PartsDialog({ item, onClose }: { item: WithParts; onClose: () => void }) {
  const { done, total } = countParts(useProgress(), item)
  const left = total - done
  return (
    <Modal title={t(`Partes de ${displayName(item)}`, `${displayName(item)} parts`)} onClose={onClose}>
      <p role="status">
        {left === 0
          ? t('Você tem todas as partes: o item está marcado como Tenho.', 'You have every part: the item is marked as Owned.')
          : done > 0
            ? t(`Faltam ${left} de ${total}: o item fica como Farmando.`, `${left} of ${total} left: the item shows as Farming.`)
            : t('Marque as partes que você já tem.', 'Check the parts you already have.')}
      </p>
      <PartsChecklist item={item} />
      <div className="actions">
        <button className="btn ghost" onClick={onClose}>
          {t('Pronto', 'Done')}
        </button>
        {left > 0 && (
          <button
            className="btn"
            data-autofocus
            onClick={() => {
              progress.setItem(item.unique_name, 'owned')
              onClose()
            }}
          >
            {t('Tenho todas', 'I have them all')}
          </button>
        )}
      </div>
    </Modal>
  )
}
