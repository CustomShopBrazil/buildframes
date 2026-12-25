import { tr, type Text } from '../lib/i18n'
import type { Category } from '../types'

export const CATEGORIES: { id: Category; label: Text }[] = [
  { id: 'warframe', label: ['Warframes', 'Warframes'] },
  { id: 'primary', label: ['Primárias', 'Primary'] },
  { id: 'secondary', label: ['Secundárias', 'Secondary'] },
  { id: 'melee', label: ['Corpo a corpo', 'Melee'] },
]

const CATEGORY_LABEL: Record<Category, Text> = {
  warframe: ['Warframe', 'Warframe'],
  primary: ['Primária', 'Primary'],
  secondary: ['Secundária', 'Secondary'],
  melee: ['Corpo a corpo', 'Melee'],
}

const CLASS_LABEL: Record<string, Text> = {
  rifle: ['Rifle', 'Rifle'],
  shotgun: ['Escopeta', 'Shotgun'],
  bow: ['Arco', 'Bow'],
  sniper: ['Sniper', 'Sniper'],
  pistol: ['Pistola', 'Pistol'],
  melee: ['Corpo a corpo', 'Melee'],
}

export const categoryLabel = (c: Category) => tr(CATEGORY_LABEL[c])
/** Classe da arma; sem tradução, mostra o valor da DE. */
export const classLabel = (c: string) => (CLASS_LABEL[c] ? tr(CLASS_LABEL[c]) : c)

export const itemLink = (uniqueName: string) => `/item?u=${encodeURIComponent(uniqueName)}`
