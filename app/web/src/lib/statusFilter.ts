import type { Text } from './i18n'
import type { ItemStatus } from './progress'

export type StatusFilter = 'todo' | 'missing' | 'leveling' | 'mastered' | 'all'

export const STATUS_FILTERS: { id: StatusFilter; label: Text }[] = [
  { id: 'todo', label: ['Falta mestrar', 'To master'] },
  { id: 'missing', label: ['Não tenho', 'Not owned'] },
  { id: 'leveling', label: ['Tenho, falta mestrar', 'Owned, to master'] },
  { id: 'mastered', label: ['Mestrados', 'Mastered'] },
  { id: 'all', label: ['Todos', 'All'] },
]

export function matchesStatus(filter: StatusFilter, status: ItemStatus | undefined) {
  switch (filter) {
    case 'todo':
      return status !== 'mastered'
    case 'missing':
      return status === undefined
    case 'leveling':
      return status === 'owned'
    case 'mastered':
      return status === 'mastered'
    default:
      return true
  }
}
