import { progress, type ItemStatus } from '../lib/progress'

/** "Tenho" e "Mestrado" de um item. Mestrado implica ter. */
export function StatusButtons({ uniqueName, status, name }: { uniqueName: string; status: ItemStatus | undefined; name: string }) {
  return (
    <div className="status-buttons">
      <button
        className="status owned"
        aria-pressed={status !== undefined}
        aria-label={`Tenho ${name}`}
        onClick={(e) => {
          e.stopPropagation()
          progress.setItem(uniqueName, status ? null : 'owned')
        }}
      >
        Tenho
      </button>
      <button
        className="status mastered"
        aria-pressed={status === 'mastered'}
        aria-label={`Mestrei ${name}`}
        onClick={(e) => {
          e.stopPropagation()
          progress.setItem(uniqueName, status === 'mastered' ? 'owned' : 'mastered')
        }}
      >
        Mestrado
      </button>
    </div>
  )
}
