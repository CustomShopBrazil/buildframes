import { t } from '../lib/i18n'
import { progress, type ItemStatus } from '../lib/progress'

/** "Tenho" e "Mestrado" de um item. Mestrado implica ter. */
export function StatusButtons({ uniqueName, status, name }: { uniqueName: string; status: ItemStatus | undefined; name: string }) {
  return (
    <div className="status-buttons">
      <button
        className="status owned"
        aria-pressed={status !== undefined}
        aria-label={`${t('Tenho', 'Owned:')} ${name}`}
        onClick={(e) => {
          e.stopPropagation()
          progress.setItem(uniqueName, status ? null : 'owned')
        }}
      >
        {t('Tenho', 'Owned')}
      </button>
      <button
        className="status mastered"
        aria-pressed={status === 'mastered'}
        aria-label={`${t('Mestrei', 'Mastered:')} ${name}`}
        onClick={(e) => {
          e.stopPropagation()
          progress.setItem(uniqueName, status === 'mastered' ? 'owned' : 'mastered')
        }}
      >
        {t('Mestrado', 'Mastered')}
      </button>
    </div>
  )
}
