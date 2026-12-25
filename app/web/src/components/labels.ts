import { tr, type Text } from '../lib/i18n'
import type { Category } from '../types'

export const CATEGORIES: { id: Category; label: Text }[] = [
  { id: 'warframe', label: ['Warframes', 'Warframes'] },
  { id: 'primary', label: ['Primárias', 'Primary'] },
  { id: 'secondary', label: ['Secundárias', 'Secondary'] },
  { id: 'melee', label: ['Corpo a corpo', 'Melee'] },
]

const CATEGORY_LABEL: Record<string, Text> = {
  warframe: ['Warframe', 'Warframe'],
  primary: ['Primária', 'Primary'],
  secondary: ['Secundária', 'Secondary'],
  melee: ['Corpo a corpo', 'Melee'],
  // só na página de regiões
  pet: ['Companheiro', 'Companion'],
  companion: ['Arma de companheiro', 'Companion weapon'],
  archwing: ['Archwing', 'Archwing'],
  archgun: ['Arma de Archwing', 'Arch-gun'],
  archmelee: ['Arma branca de Archwing', 'Arch-melee'],
  necramech: ['Necramech', 'Necramech'],
  zaw: ['Zaw', 'Zaw'],
  kitgun: ['Kitgun', 'Kitgun'],
  amp: ['Amp', 'Amp'],
  kdrive: ['K-Drive', 'K-Drive'],
}

const CLASS_LABEL: Record<string, Text> = {
  rifle: ['Rifle', 'Rifle'],
  shotgun: ['Escopeta', 'Shotgun'],
  bow: ['Arco', 'Bow'],
  sniper: ['Sniper', 'Sniper'],
  pistol: ['Pistola', 'Pistol'],
  melee: ['Corpo a corpo', 'Melee'],
}

export const categoryLabel = (c: string) => (CATEGORY_LABEL[c] ? tr(CATEGORY_LABEL[c]) : c)
/** Classe da arma; sem tradução, mostra o valor da DE. */
export const classLabel = (c: string) => (CLASS_LABEL[c] ? tr(CLASS_LABEL[c]) : c)

export const itemLink = (uniqueName: string) => `/item?u=${encodeURIComponent(uniqueName)}`
