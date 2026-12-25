import { tr, type Text } from '../lib/i18n'
import type { Category } from '../types'

export const CATEGORIES: { id: Category; label: Text }[] = [
  { id: 'warframe', label: ['Warframes', 'Warframes'] },
  { id: 'primary', label: ['Primárias', 'Primary'] },
  { id: 'secondary', label: ['Secundárias', 'Secondary'] },
  { id: 'melee', label: ['Corpo a corpo', 'Melee'] },
]

/** Tudo que dá maestria, na ordem da checklist da wiki. */
export const MASTERY_CATEGORIES: { id: string; label: Text }[] = [
  ...CATEGORIES,
  { id: 'sentinel', label: ['Sentinelas', 'Sentinels'] },
  { id: 'moa', label: ['MOAs', 'MOAs'] },
  { id: 'hound', label: ['Hounds', 'Hounds'] },
  { id: 'beast', label: ['Kubrows, Kavats e outros', 'Kubrows, Kavats and others'] },
  { id: 'companion', label: ['Armas robóticas', 'Robotic weapons'] },
  { id: 'amp', label: ['Amps (prismas)', 'Amps (prisms)'] },
  { id: 'kitgun', label: ['Kitguns (câmaras)', 'Kitguns (chambers)'] },
  { id: 'zaw', label: ['Zaws (pontas)', 'Zaws (strikes)'] },
  { id: 'archwing', label: ['Archwings', 'Archwings'] },
  { id: 'archgun', label: ['Armas de Archwing', 'Arch-guns'] },
  { id: 'archmelee', label: ['Armas brancas de Archwing', 'Arch-melee'] },
  { id: 'necramech', label: ['Necramechs', 'Necramechs'] },
  { id: 'kdrive', label: ['K-Drives', 'K-Drives'] },
  { id: 'plexus', label: ['Plexus (Railjack)', 'Plexus (Railjack)'] },
]

const CATEGORY_LABEL: Record<string, Text> = {
  warframe: ['Warframe', 'Warframe'],
  primary: ['Primária', 'Primary'],
  secondary: ['Secundária', 'Secondary'],
  melee: ['Corpo a corpo', 'Melee'],
  // fora do arsenal
  sentinel: ['Sentinela', 'Sentinel'],
  moa: ['MOA', 'MOA'],
  hound: ['Hound', 'Hound'],
  beast: ['Companheiro animal', 'Beast companion'],
  companion: ['Arma robótica', 'Robotic weapon'],
  plexus: ['Plexus (Railjack)', 'Plexus (Railjack)'],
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
