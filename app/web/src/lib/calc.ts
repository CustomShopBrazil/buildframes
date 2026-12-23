/**
 * Regras do editor de builds: slots, capacidade (dreno) e atributos finais.
 *
 * As fórmulas seguem as regras públicas do jogo de forma simplificada:
 * - dreno do mod = dreno base + rank; polaridade igual ao slot → metade (arredonda
 *   para cima); diferente → +25% (arredonda para cima);
 * - aura soma capacidade (dreno base negativo na DE); polaridade igual → dobra;
 * - bônus percentuais do mesmo atributo somam entre si e multiplicam o valor base;
 * - elementos combinam na ordem dos slots; os da própria arma combinam por último.
 * Efeitos com condição ("ao mirar", "em combo"...) e gatilho ("ao matar") não
 * entram nos números: aparecem só no texto do mod.
 */
import type { BuildData, Category, Effect, Item, Mod, Polarity, SlotId, SlotState } from '../types'

export const NORMAL_SLOTS: SlotId[] = ['0', '1', '2', '3', '4', '5', '6', '7']

export function slotIds(category: Category): SlotId[] {
  return category === 'warframe' ? ['aura', 'exilus', ...NORMAL_SLOTS] : ['exilus', ...NORMAL_SLOTS]
}

export function emptyBuild(): BuildData {
  return { reactor: true, slots: {} }
}

export function slot(data: BuildData, id: SlotId): SlotState {
  return data.slots[id] ?? { mod: null, rank: 0, polarity: null }
}

/** Rank máximo do item (30; armas Kuva/Tenet etc. chegam a 40). */
export function maxRank(item: Item): number {
  const r = Number(item.stats.max_rank)
  return item.kind === 'weapon' && r > 0 ? r : 30
}

export const isAura = (mod: Mod) => mod.type === 'AURA' || mod.base_drain < 0

/** O mod pode ir neste slot? */
export function canPlace(mod: Mod, id: SlotId): boolean {
  if (id === 'aura') return isAura(mod)
  if (isAura(mod)) return false
  if (id === 'exilus') return mod.is_exilus
  return true
}

/**
 * Capacidade consumida pelo mod no slot (negativa = aura somando capacidade).
 */
export function drain(mod: Mod, rank: number, slotPolarity: Polarity | null): number {
  const matches = slotPolarity !== null && slotPolarity === mod.polarity
  const mismatched = slotPolarity !== null && !matches
  if (isAura(mod)) {
    const bonus = Math.abs(mod.base_drain) + rank
    if (matches) return -bonus * 2
    if (mismatched) return -Math.floor(bonus * 0.75)
    return -bonus
  }
  const cost = mod.base_drain + rank
  if (matches) return Math.ceil(cost / 2)
  if (mismatched) return Math.ceil(cost * 1.25)
  return cost
}

export type Placed = { id: SlotId; mod: Mod; rank: number; polarity: Polarity | null }

/** Mods equipados, na ordem dos slots. */
export function placed(data: BuildData, category: Category, mods: Map<string, Mod>): Placed[] {
  return slotIds(category).flatMap((id) => {
    const s = slot(data, id)
    const mod = s.mod ? mods.get(s.mod) : undefined
    return mod ? [{ id, mod, rank: Math.min(s.rank, mod.fusion_limit), polarity: s.polarity }] : []
  })
}

export type Capacity = { total: number; used: number; free: number; forma: number }

export function capacity(item: Item, data: BuildData, mods: Map<string, Mod>): Capacity {
  const base = maxRank(item) * (data.reactor ? 2 : 1)
  let total = base
  let used = 0
  for (const p of placed(data, item.category, mods)) {
    const d = drain(p.mod, p.rank, p.polarity)
    if (d < 0) total += -d
    else used += d
  }
  const forma = slotIds(item.category).filter((id) => slot(data, id).polarity !== null).length
  return { total, used, free: total - used, forma }
}

/** Valor do efeito no rank (com sinal), se for um atributo simples. */
export function effectValue(effect: Effect, rank: number): number | null {
  if (effect.kind !== 'stat' || effect.condition || !effect.stat) return null
  const ranks = effect.ranks ?? []
  const r = ranks[Math.min(rank, ranks.length - 1)]
  return r ? r.value : null
}

/** Soma de bônus por atributo: percentuais e valores fixos à parte. */
export function bonuses(list: Placed[]) {
  const pct: Record<string, number> = {}
  const flat: Record<string, number> = {}
  for (const p of list) {
    for (const e of p.mod.effects) {
      const v = effectValue(e, p.rank)
      if (v === null || !e.stat) continue
      const target = e.unit === 'percent' ? pct : flat
      target[e.stat] = (target[e.stat] ?? 0) + v
    }
  }
  return { pct, flat }
}

export type StatFormat = 'int' | 'dec' | 'pct' | 'mult' | 'sec'

export type StatRow = {
  key: string
  label: string
  base: number
  value: number
  format: StatFormat
  /** Menor é melhor (ex.: tempo de recarga). */
  lowerIsBetter?: boolean
  group?: string
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}

function warframeStats(item: Item, list: Placed[]): StatRow[] {
  const { pct, flat } = bonuses(list)
  const s = item.stats
  const row = (key: string, label: string, base: number, format: StatFormat = 'int'): StatRow => ({
    key,
    label,
    base,
    value: base * (1 + (pct[key] ?? 0) / 100) + (flat[key] ?? 0),
    format,
    group: 'Sobrevivência',
  })
  const ability = (key: string, label: string, min: number, max: number): StatRow => ({
    key,
    label,
    base: 1,
    value: clamp(1 + (pct[key] ?? 0) / 100, min, max),
    format: 'pct',
    group: 'Habilidades',
  })
  return [
    row('health', 'Saúde', num(s.health)),
    row('shield_capacity', 'Escudo', num(s.shield_capacity)),
    row('armor', 'Armadura', num(s.armor)),
    row('energy_max', 'Energia', num(s.energy_max)),
    { ...row('sprint_speed', 'Velocidade de corrida', num(s.sprint_speed), 'dec'), group: 'Mobilidade' },
    ability('ability_strength', 'Força', 0, 99),
    ability('ability_duration', 'Duração', 0.125, 99),
    ability('ability_range', 'Alcance', 0.34, 99),
    ability('ability_efficiency', 'Eficiência', 0, 1.75),
  ]
}

const PHYSICAL = ['impact', 'puncture', 'slash'] as const
const PRIMARY_ELEMENTS = ['heat', 'cold', 'electricity', 'toxin'] as const
const COMBOS: Record<string, string> = {
  'cold+heat': 'blast',
  'electricity+toxin': 'corrosive',
  'heat+toxin': 'gas',
  'cold+electricity': 'magnetic',
  'electricity+heat': 'radiation',
  'cold+toxin': 'viral',
}

export const DAMAGE_LABELS: Record<string, string> = {
  impact: 'Impacto',
  puncture: 'Perfuração',
  slash: 'Corte',
  heat: 'Calor',
  cold: 'Frio',
  electricity: 'Eletricidade',
  toxin: 'Toxina',
  blast: 'Explosão',
  corrosive: 'Corrosivo',
  gas: 'Gás',
  magnetic: 'Magnético',
  radiation: 'Radiação',
  viral: 'Viral',
  void: 'Void',
  tau: 'Tau',
  true: 'Verdadeiro',
}

/**
 * Dano final por tipo. Elementos primários dos mods entram na ordem dos slots;
 * os da arma entram depois; pares consecutivos viram elemento combinado.
 */
export function damageBreakdown(item: Item, list: Placed[]): Record<string, number> {
  const base = (item.stats.damage ?? {}) as Record<string, number>
  const { pct } = bonuses(list)
  const dmgPct = (pct.damage ?? 0) + (item.category === 'melee' ? (pct.melee_damage ?? 0) : 0)
  const mult = 1 + dmgPct / 100
  const baseTotal = Object.values(base).reduce((a, b) => a + b, 0)
  const modded = baseTotal * mult

  const out: Record<string, number> = {}
  const add = (k: string, v: number) => {
    if (v > 0) out[k] = (out[k] ?? 0) + v
  }
  for (const [k, v] of Object.entries(base)) {
    if (PHYSICAL.includes(k as (typeof PHYSICAL)[number])) add(k, v * mult * (1 + (pct[k] ?? 0) / 100))
    else if (!PRIMARY_ELEMENTS.includes(k as (typeof PRIMARY_ELEMENTS)[number])) add(k, v * mult)
  }

  // ordem de entrada dos elementos primários (mods primeiro, na ordem dos slots)
  const order: string[] = []
  const amount: Record<string, number> = {}
  for (const p of list) {
    for (const e of p.mod.effects) {
      const v = effectValue(e, p.rank)
      if (v === null || !e.stat || !PRIMARY_ELEMENTS.includes(e.stat as (typeof PRIMARY_ELEMENTS)[number])) continue
      if (!order.includes(e.stat)) order.push(e.stat)
      amount[e.stat] = (amount[e.stat] ?? 0) + (modded * v) / 100
    }
  }
  for (const el of PRIMARY_ELEMENTS) {
    if (base[el] > 0) {
      if (!order.includes(el)) order.push(el)
      amount[el] = (amount[el] ?? 0) + base[el] * mult
    }
  }
  for (let i = 0; i < order.length; i += 2) {
    const a = order[i]
    const b = order[i + 1]
    if (b === undefined) {
      add(a, amount[a])
      continue
    }
    const combo = COMBOS[[a, b].sort().join('+')]
    add(combo, amount[a] + amount[b])
  }
  return out
}

function weaponStats(item: Item, list: Placed[]): StatRow[] {
  const { pct, flat } = bonuses(list)
  const s = item.stats
  const melee = item.category === 'melee'
  const p = (k: string) => 1 + (pct[k] ?? 0) / 100

  const damage = damageBreakdown(item, list)
  const total = Object.values(damage).reduce((a, b) => a + b, 0)
  const baseTotal = num(s.total_damage)
  const cc = num(s.critical_chance) * p('critical_chance') + (flat.critical_chance ?? 0) / 100
  const cm = num(s.critical_multiplier) * p('critical_damage')
  const sc = num(s.status_chance) * p('status_chance')
  const rateKey = melee ? 'attack_speed' : 'fire_rate'
  const rate = num(s.fire_rate) * p(rateKey)
  const multishot = melee ? 1 : num(s.multishot) * p('multishot')

  const avg = (t: number, ms: number, c: number, m: number) => t * ms * (1 + c * (m - 1))
  const baseAvg = avg(baseTotal, melee ? 1 : num(s.multishot), num(s.critical_chance), num(s.critical_multiplier))
  const avgHit = avg(total, multishot, cc, cm)

  const rows: StatRow[] = [
    { key: 'total_damage', label: 'Dano total', base: baseTotal, value: total, format: 'dec', group: 'Dano' },
    { key: 'critical_chance', label: 'Chance crítica', base: num(s.critical_chance), value: cc, format: 'pct', group: 'Dano' },
    { key: 'critical_damage', label: 'Multiplicador crítico', base: num(s.critical_multiplier), value: cm, format: 'mult', group: 'Dano' },
    { key: 'status_chance', label: 'Chance de status', base: num(s.status_chance), value: sc, format: 'pct', group: 'Dano' },
    {
      key: rateKey,
      label: melee ? 'Velocidade de ataque' : 'Cadência',
      base: num(s.fire_rate),
      value: rate,
      format: 'dec',
      group: 'Uso',
    },
  ]
  if (!melee) {
    rows.push(
      { key: 'multishot', label: 'Multishot', base: num(s.multishot), value: multishot, format: 'dec', group: 'Uso' },
      {
        key: 'magazine_size',
        label: 'Pente',
        base: num(s.magazine_size),
        value: Math.round(num(s.magazine_size) * p('magazine_capacity')),
        format: 'int',
        group: 'Uso',
      },
      {
        key: 'reload_time',
        label: 'Recarga',
        base: num(s.reload_time),
        value: num(s.reload_time) / Math.max(0.01, p('reload_speed')),
        format: 'sec',
        lowerIsBetter: true,
        group: 'Uso',
      },
    )
  } else {
    rows.push({ key: 'range', label: 'Alcance', base: num(s.range), value: num(s.range) + (flat.range ?? 0), format: 'dec', group: 'Uso' })
  }
  rows.push(
    { key: 'avg_hit', label: 'Dano médio por disparo', base: baseAvg, value: avgHit, format: 'int', group: 'Resumo' },
    { key: 'burst_dps', label: 'DPS (sem recarga)', base: baseAvg * num(s.fire_rate), value: avgHit * rate, format: 'int', group: 'Resumo' },
  )
  return rows
}

export function computeStats(item: Item, list: Placed[]): StatRow[] {
  return item.kind === 'warframe' ? warframeStats(item, list) : weaponStats(item, list)
}

export function formatStat(v: number, format: StatFormat): string {
  switch (format) {
    case 'int':
      return Math.round(v).toLocaleString('pt-BR')
    case 'dec':
      return v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
    case 'pct':
      return `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
    case 'mult':
      return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}x`
    case 'sec':
      return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}s`
  }
}

/** Remove as marcações da DE (`<DT_FIRE_COLOR>`, `|DAMAGE|`) de textos do jogo. */
export function cleanText(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\|[A-Z_]+\|/g, 'X')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Texto do mod no rank (da DE, já no idioma), sem as marcações. */
export function modText(mod: Mod, rank: number): string[] {
  const lines = mod.level_stats[Math.min(rank, mod.level_stats.length - 1)] ?? []
  return lines.map(cleanText)
}
