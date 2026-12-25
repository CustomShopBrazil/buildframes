/**
 * Maestria: XP que cada item dá ao chegar no rank máximo e o MR equivalente.
 *
 * Regras do jogo: warframes dão 200 XP de maestria por rank e armas 100 por rank
 * (rank 30 → 6.000 e 3.000; armas de rank 40 → 4.000). O MR n exige 2.500 × n² de XP
 * até o MR 30; cada rank lendário depois soma 147.500.
 */
import type { ArsenalItem } from '../types'
import { t } from './i18n'

export function itemXp(item: Pick<ArsenalItem, 'category' | 'max_rank'>): number {
  return (item.category === 'warframe' ? 200 : 100) * (item.max_rank ?? 30)
}

/** XP total para chegar ao MR `rank` (31 = Lendário 1...). */
export function xpForRank(rank: number): number {
  if (rank <= 30) return 2500 * rank * rank
  return 2_250_000 + 147_500 * (rank - 30)
}

export function rankLabel(rank: number): string {
  return rank > 30 ? `${t('Lendário', 'Legendary')} ${rank - 30}` : `MR ${rank}`
}

export type RankInfo = {
  rank: number
  label: string
  /** XP do próximo rank. */
  next: number
  /** Quanto falta para o próximo rank. */
  missing: number
  /** 0..1 dentro do rank atual. */
  progress: number
}

export function rankFromXp(xp: number): RankInfo {
  let rank = 0
  while (xpForRank(rank + 1) <= xp) rank++
  const base = xpForRank(rank)
  const next = xpForRank(rank + 1)
  return { rank, label: rankLabel(rank), next, missing: next - xp, progress: (xp - base) / (next - base) }
}
