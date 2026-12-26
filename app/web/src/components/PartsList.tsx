import { t } from '../lib/i18n'
import { countParts, hasPart, partLabel, type WithParts } from '../lib/parts'
import { progress, useProgress } from '../lib/progress'

/** One checkbox per part. Checking the last one marks the item as owned. */
export function PartsChecklist({ item }: { item: WithParts }) {
  const p = useProgress()
  const id = item.unique_name
  const parts = item.parts ?? []
  const ids = parts.map((x) => x.id)
  return (
    <ul className="node-list parts-list">
      {parts.map((x) => (
        <li key={x.id}>
          <label className="node">
            <input
              type="checkbox"
              checked={hasPart(p, id, x.id)}
              // mastery is permanent: unchecking a part must not undo it
              disabled={p.items[id] === 'mastered'}
              onChange={(e) => progress.setPart(id, x.id, e.target.checked, ids)}
            />
            <span className="node-name">{partLabel(x, item)}</span>
            {x.count > 1 && <span className="num">×{x.count}</span>}
          </label>
        </li>
      ))}
    </ul>
  )
}

/** Parts section of the side panel, or a notice when the item has none. */
export function PartsList({ item }: { item: WithParts }) {
  const { done, total } = countParts(useProgress(), item)
  // not synced yet: saying "no parts" would be wrong
  if (!item.parts) return null
  return (
    <section className="parts" aria-label={t('Partes', 'Parts')}>
      <h3>
        {t('Partes', 'Parts')}
        {total > 0 && (
          <span className="num">
            {done}/{total}
          </span>
        )}
      </h3>
      {total > 0 ? <PartsChecklist item={item} /> : <p className="muted">{t('Este item não tem partes separadas.', 'This item has no separate parts.')}</p>}
    </section>
  )
}
