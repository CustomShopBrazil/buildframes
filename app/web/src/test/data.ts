/** Dados de exemplo nos formatos reais da API (recortes de warframes, armas e mods). */
import type { Effect, Item, Mod } from '../types'

const stat = (stat: string, perRank: number[], unit: Effect['unit'] = 'percent'): Effect => ({
  kind: 'stat',
  template: '',
  values: perRank.map((v) => [v]),
  stat,
  unit,
  ranks: perRank.map((value) => ({ value })),
})

export function mod(over: Partial<Mod> & Pick<Mod, 'unique_name' | 'name'>): Mod {
  return {
    description: null,
    type: 'PRIMARY',
    compat_name: 'Rifle',
    polarity: 'madurai',
    rarity: 'common',
    base_drain: 4,
    fusion_limit: 10,
    is_exilus: false,
    is_augment: false,
    image: null,
    level_stats: [],
    effects: [],
    ...over,
  }
}

const ranks = (n: number, step: number) => Array.from({ length: n + 1 }, (_, i) => step * (i + 1))

export const serration = mod({
  unique_name: '/Mods/Serration',
  name: 'Serration',
  rarity: 'uncommon',
  effects: [stat('damage', ranks(10, 15))],
  level_stats: ranks(10, 15).map((v) => [`+${v}% Damage`]),
})
export const pointStrike = mod({
  unique_name: '/Mods/PointStrike',
  name: 'Point Strike',
  fusion_limit: 5,
  effects: [stat('critical_chance', ranks(5, 25))],
})
export const hellfire = mod({
  unique_name: '/Mods/Hellfire',
  name: 'Hellfire',
  polarity: 'naramon',
  base_drain: 6,
  fusion_limit: 5,
  effects: [stat('heat', ranks(5, 15))],
})
export const cryoRounds = mod({
  unique_name: '/Mods/Cryo',
  name: 'Cryo Rounds',
  polarity: 'naramon',
  base_drain: 6,
  fusion_limit: 5,
  effects: [stat('cold', ranks(5, 15))],
})
export const aimed = mod({
  unique_name: '/Mods/Aimed',
  name: 'Aimed Accuracy',
  is_exilus: true,
  fusion_limit: 5,
  effects: [{ ...stat('critical_chance', ranks(5, 10)), condition: 'when aiming' }],
})
export const vitality = mod({
  unique_name: '/Mods/Vitality',
  name: 'Vitality',
  type: 'WARFRAME',
  compat_name: 'WARFRAME',
  polarity: 'vazarin',
  base_drain: 2,
  effects: [stat('health', ranks(10, 40))],
})
export const streamline = mod({
  unique_name: '/Mods/Streamline',
  name: 'Streamline',
  type: 'WARFRAME',
  polarity: 'naramon',
  fusion_limit: 5,
  effects: [stat('ability_efficiency', ranks(5, 5))],
})
export const steelCharge = mod({
  unique_name: '/Mods/SteelCharge',
  name: 'Steel Charge',
  type: 'AURA',
  compat_name: 'AURA',
  base_drain: -4,
  fusion_limit: 5,
})

export const braton: Item = {
  unique_name: '/Lotus/Weapons/Tenno/Rifle/Rifle',
  kind: 'weapon',
  category: 'primary',
  name: 'Braton',
  description: 'Rifle',
  passive: null,
  mastery_req: 0,
  image: null,
  abilities: [],
  stats: {
    total_damage: 24,
    damage: { impact: 7.92, puncture: 7.92, slash: 8.16 },
    critical_chance: 0.12,
    critical_multiplier: 1.6,
    status_chance: 0.06,
    fire_rate: 8.75,
    multishot: 1,
    magazine_size: 45,
    reload_time: 2,
    weapon_class: 'rifle',
    max_rank: 30,
  },
}

export const volt: Item = {
  unique_name: '/Lotus/Powersuits/Volt/Volt',
  kind: 'warframe',
  category: 'warframe',
  name: 'Volt',
  description: 'Eletricidade',
  passive: 'Cargas elétricas',
  mastery_req: 0,
  image: null,
  abilities: [{ unique_name: '/A/Shock', name: 'Eletrocussão', description: 'Choque' }],
  stats: { health: 270, shield_capacity: 455, armor: 105, energy_max: 100, sprint_speed: 1 },
}

export const modMap = (...mods: Mod[]) => new Map(mods.map((m) => [m.unique_name, m]))
