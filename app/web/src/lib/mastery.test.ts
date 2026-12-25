import { describe, expect, it } from 'vitest'
import { itemXp, rankFromXp, xpForRank } from './mastery'

describe('maestria', () => {
  it('XP por item: warframe 200/rank, arma 100/rank', () => {
    expect(itemXp({ category: 'warframe', max_rank: 30 })).toBe(6000)
    expect(itemXp({ category: 'primary', max_rank: 30 })).toBe(3000)
    expect(itemXp({ category: 'melee', max_rank: 40 })).toBe(4000)
    expect(itemXp({ category: 'secondary', max_rank: null })).toBe(3000)
  })

  it('XP para cada MR, incluindo os lendários', () => {
    expect(xpForRank(1)).toBe(2500)
    expect(xpForRank(30)).toBe(2_250_000)
    expect(xpForRank(31)).toBe(2_397_500)
  })

  it('MR equivalente e quanto falta', () => {
    expect(rankFromXp(0)).toMatchObject({ rank: 0, label: 'MR 0', next: 2500, missing: 2500 })
    const r = rankFromXp(12_000)
    expect(r.rank).toBe(2)
    expect(r.missing).toBe(22_500 - 12_000)
    expect(r.progress).toBeCloseTo((12_000 - 10_000) / (22_500 - 10_000))
    expect(rankFromXp(2_400_000).label).toBe('Lendário 1')
  })
})
