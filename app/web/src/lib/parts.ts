/** Parts of an item (blueprint and components) and which ones the player has. */
import type { ItemPart, MasteryItem } from '../types'
import { t } from './i18n'
import { displayName } from './names'
import type { Progress } from './progress'

/** What the parts screens need from an item. */
export type WithParts = Pick<MasteryItem, 'unique_name' | 'name' | 'name_en' | 'parts'>

/** `Volt Prime Chassis` (or `Volt Prime: Chassi`) → `Chassis`. No name = the item's own blueprint. */
export function partLabel(part: ItemPart, item: Pick<MasteryItem, 'name' | 'name_en'>): string {
  if (!part.name || !part.name_en) return t('Diagrama', 'Blueprint')
  const name = displayName({ name: part.name, name_en: part.name_en })
  const base = displayName(item)
  const rest = name.startsWith(base) ? name.slice(base.length).match(/^:? (\p{L}.*)$/u)?.[1] : undefined
  return rest ?? name
}

/** An owned or mastered item is complete: only unfinished items keep a list of parts. */
export const hasPart = (p: Progress, item: string, part: string) => p.items[item] !== undefined || (p.parts[item]?.includes(part) ?? false)

export function countParts(p: Progress, item: WithParts) {
  const parts = item.parts ?? []
  return { done: parts.filter((x) => hasPart(p, item.unique_name, x.id)).length, total: parts.length }
}

/** Has some of the parts, but not the item yet. */
export const isFarming = (p: Progress, item: WithParts) => p.items[item.unique_name] === undefined && countParts(p, item).done > 0
