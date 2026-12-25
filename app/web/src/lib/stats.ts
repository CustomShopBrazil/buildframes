/**
 * Atributos base de warframes e armas (como a DE publica) e textos do jogo.
 */
import type { Item, Mod } from '../types'
import { langTag, t, tr, type Text } from './i18n'

export type StatFormat = 'int' | 'dec' | 'pct' | 'mult' | 'sec'

export type StatRow = { key: string; label: string; value: number; format: StatFormat; group: string }

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

const DAMAGE_LABELS: Record<string, Text> = {
  impact: ['Impacto', 'Impact'],
  puncture: ['Perfuração', 'Puncture'],
  slash: ['Corte', 'Slash'],
  heat: ['Calor', 'Heat'],
  cold: ['Frio', 'Cold'],
  electricity: ['Eletricidade', 'Electricity'],
  toxin: ['Toxina', 'Toxin'],
  blast: ['Explosão', 'Blast'],
  corrosive: ['Corrosivo', 'Corrosive'],
  gas: ['Gás', 'Gas'],
  magnetic: ['Magnético', 'Magnetic'],
  radiation: ['Radiação', 'Radiation'],
  viral: ['Viral', 'Viral'],
  void: ['Void', 'Void'],
  tau: ['Tau', 'Tau'],
  true: ['Verdadeiro', 'True'],
}

export const damageLabel = (type: string) => (DAMAGE_LABELS[type] ? tr(DAMAGE_LABELS[type]) : type)

/** Dano base por tipo (só os tipos com valor). */
export function damageBreakdown(item: Item): Record<string, number> {
  const base = (item.stats.damage ?? {}) as Record<string, number>
  return Object.fromEntries(Object.entries(base).filter(([, v]) => v > 0))
}

function warframeStats(item: Item): StatRow[] {
  const s = item.stats
  const row = (key: string, label: string, format: StatFormat = 'int', group = t('Sobrevivência', 'Survivability')): StatRow => ({
    key,
    label,
    value: num(s[key]),
    format,
    group,
  })
  return [
    row('health', t('Saúde', 'Health')),
    row('shield_capacity', t('Escudo', 'Shield')),
    row('armor', t('Armadura', 'Armor')),
    row('energy_max', t('Energia', 'Energy')),
    row('sprint_speed', t('Velocidade de corrida', 'Sprint speed'), 'dec', t('Mobilidade', 'Mobility')),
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
    row('total_damage', t('Dano total', 'Total damage'), 'dec', t('Dano', 'Damage')),
    row('critical_chance', t('Chance crítica', 'Critical chance'), 'pct', t('Dano', 'Damage')),
    row('critical_multiplier', t('Multiplicador crítico', 'Critical multiplier'), 'mult', t('Dano', 'Damage')),
    row('status_chance', t('Chance de status', 'Status chance'), 'pct', t('Dano', 'Damage')),
    row('fire_rate', melee ? t('Velocidade de ataque', 'Attack speed') : t('Cadência', 'Fire rate'), 'dec', t('Uso', 'Handling')),
  ]
  if (melee) rows.push(row('range', t('Alcance', 'Range'), 'dec', t('Uso', 'Handling')))
  else
    rows.push(
      row('multishot', 'Multishot', 'dec', t('Uso', 'Handling')),
      row('magazine_size', t('Pente', 'Magazine'), 'int', t('Uso', 'Handling')),
      row('reload_time', t('Recarga', 'Reload'), 'sec', t('Uso', 'Handling')),
    )
  return rows
}

export function baseStats(item: Item): StatRow[] {
  return item.kind === 'warframe' ? warframeStats(item) : weaponStats(item)
}

export function formatStat(v: number, format: StatFormat): string {
  switch (format) {
    case 'int':
      return Math.round(v).toLocaleString(langTag())
    case 'dec':
      return v.toLocaleString(langTag(), { maximumFractionDigits: 2 })
    case 'pct':
      return `${(v * 100).toLocaleString(langTag(), { maximumFractionDigits: 1 })}%`
    case 'mult':
      return `${v.toLocaleString(langTag(), { maximumFractionDigits: 2 })}x`
    case 'sec':
      return `${v.toLocaleString(langTag(), { maximumFractionDigits: 2 })}s`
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
