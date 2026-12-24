/**
 * Atributos base de warframes e armas (como a DE publica) e textos do jogo.
 */
import type { Item, Mod } from '../types'

export type StatFormat = 'int' | 'dec' | 'pct' | 'mult' | 'sec'

export type StatRow = { key: string; label: string; value: number; format: StatFormat; group: string }

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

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

/** Dano base por tipo (só os tipos com valor). */
export function damageBreakdown(item: Item): Record<string, number> {
  const base = (item.stats.damage ?? {}) as Record<string, number>
  return Object.fromEntries(Object.entries(base).filter(([, v]) => v > 0))
}

function warframeStats(item: Item): StatRow[] {
  const s = item.stats
  const row = (key: string, label: string, format: StatFormat = 'int', group = 'Sobrevivência'): StatRow => ({
    key,
    label,
    value: num(s[key]),
    format,
    group,
  })
  return [
    row('health', 'Saúde'),
    row('shield_capacity', 'Escudo'),
    row('armor', 'Armadura'),
    row('energy_max', 'Energia'),
    row('sprint_speed', 'Velocidade de corrida', 'dec', 'Mobilidade'),
  ]
}

function weaponStats(item: Item): StatRow[] {
  const s = item.stats
  const melee = item.category === 'melee'
  const row = (key: string, label: string, format: StatFormat, group: string): StatRow => ({
    key,
    label,
    value: num(s[key]),
    format,
    group,
  })
  const rows = [
    row('total_damage', 'Dano total', 'dec', 'Dano'),
    row('critical_chance', 'Chance crítica', 'pct', 'Dano'),
    row('critical_multiplier', 'Multiplicador crítico', 'mult', 'Dano'),
    row('status_chance', 'Chance de status', 'pct', 'Dano'),
    row('fire_rate', melee ? 'Velocidade de ataque' : 'Cadência', 'dec', 'Uso'),
  ]
  if (melee) rows.push(row('range', 'Alcance', 'dec', 'Uso'))
  else
    rows.push(
      row('multishot', 'Multishot', 'dec', 'Uso'),
      row('magazine_size', 'Pente', 'int', 'Uso'),
      row('reload_time', 'Recarga', 'sec', 'Uso'),
    )
  return rows
}

export function baseStats(item: Item): StatRow[] {
  return item.kind === 'warframe' ? warframeStats(item) : weaponStats(item)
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

/** Dreno do mod no rank (negativo = aura, que soma capacidade). */
export function modDrain(mod: Mod, rank: number): number {
  return mod.base_drain < 0 ? mod.base_drain - rank : mod.base_drain + rank
}
