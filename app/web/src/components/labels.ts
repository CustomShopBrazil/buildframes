import type { Category } from '../types'

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'warframe', label: 'Warframes' },
  { id: 'primary', label: 'Primárias' },
  { id: 'secondary', label: 'Secundárias' },
  { id: 'melee', label: 'Corpo a corpo' },
]

export const CATEGORY_LABEL: Record<Category, string> = {
  warframe: 'Warframe',
  primary: 'Primária',
  secondary: 'Secundária',
  melee: 'Corpo a corpo',
}

export const CLASS_LABEL: Record<string, string> = {
  rifle: 'Rifle',
  shotgun: 'Escopeta',
  bow: 'Arco',
  sniper: 'Sniper',
  pistol: 'Pistola',
  melee: 'Corpo a corpo',
}

export const itemLink = (uniqueName: string) => `/item?u=${encodeURIComponent(uniqueName)}`
export const newBuildLink = (uniqueName: string) => `/build/new?u=${encodeURIComponent(uniqueName)}`
