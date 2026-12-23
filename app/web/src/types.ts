/** Formatos devolvidos pelo back (que repassa o data_warframe). */

export type Category = 'warframe' | 'primary' | 'secondary' | 'melee'

export type Polarity =
  | 'madurai'
  | 'vazarin'
  | 'naramon'
  | 'zenurik'
  | 'unairu'
  | 'penjaga'
  | 'umbra'
  | 'universal'
  | 'any'

export type ArsenalItem = {
  unique_name: string
  name: string
  category: Category
  image: string | null
  mastery_req: number
  weapon_class: string | null
}

export type Ability = { unique_name: string; name: string; description: string }

export type Item = {
  unique_name: string
  kind: 'warframe' | 'weapon'
  category: Category
  name: string
  description: string | null
  passive: string | null
  mastery_req: number
  image: string | null
  stats: Record<string, unknown>
  abilities: Ability[]
}

export type EffectRank = { value: number; duration_s?: number; max_stacks?: number }

export type Effect = {
  kind: 'stat' | 'triggered' | 'text'
  template: string
  values: number[][]
  stat?: string
  unit?: 'percent' | 'seconds' | 'meters' | 'multiplier' | 'flat'
  condition?: string
  trigger?: string
  damage_types?: string[]
  ranks?: EffectRank[]
}

export type Mod = {
  unique_name: string
  name: string
  description: string | null
  type: string | null
  compat_name: string | null
  polarity: Polarity | null
  rarity: string | null
  base_drain: number
  fusion_limit: number
  is_exilus: boolean
  is_augment: boolean
  image: string | null
  level_stats: string[][]
  effects: Effect[]
}

export type SlotId = 'aura' | 'exilus' | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7'

export type SlotState = { mod: string | null; rank: number; polarity: Polarity | null }

export type BuildData = {
  /** Orokin Reactor/Catalyst instalado: capacidade x2. */
  reactor: boolean
  slots: Partial<Record<SlotId, SlotState>>
}

export type Build = {
  id: string
  name: string
  item_unique_name: string
  item_name: string
  item_category: Category
  data: BuildData
  created_at: string
  updated_at: string
}
