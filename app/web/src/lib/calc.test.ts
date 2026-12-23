import { describe, expect, it } from 'vitest'
import {
  canPlace,
  capacity,
  computeStats,
  damageBreakdown,
  drain,
  formatStat,
  modText,
  placed,
  slotIds,
} from './calc'
import type { BuildData } from '../types'
import {
  aimed,
  braton,
  cryoRounds,
  hellfire,
  modMap,
  pointStrike,
  serration,
  steelCharge,
  streamline,
  vitality,
  volt,
} from '../test/data'

const value = (rows: ReturnType<typeof computeStats>, key: string) => rows.find((r) => r.key === key)!.value

describe('slots', () => {
  it('warframe tem aura e exilus; arma só exilus', () => {
    expect(slotIds('warframe')).toEqual(['aura', 'exilus', '0', '1', '2', '3', '4', '5', '6', '7'])
    expect(slotIds('primary')[0]).toBe('exilus')
  })

  it('respeita o tipo de slot', () => {
    expect(canPlace(steelCharge, 'aura')).toBe(true)
    expect(canPlace(steelCharge, '0')).toBe(false)
    expect(canPlace(vitality, 'aura')).toBe(false)
    expect(canPlace(vitality, 'exilus')).toBe(false)
    expect(canPlace(aimed, 'exilus')).toBe(true)
    expect(canPlace(aimed, '3')).toBe(true)
  })
})

describe('dreno', () => {
  it('soma rank, divide na polaridade igual e aumenta na diferente', () => {
    expect(drain(serration, 10, null)).toBe(14)
    expect(drain(serration, 10, 'madurai')).toBe(7)
    expect(drain(serration, 10, 'vazarin')).toBe(18)
    expect(drain(streamline, 5, 'naramon')).toBe(5) // 9/2 arredonda para cima
  })

  it('aura soma capacidade e dobra na polaridade igual', () => {
    expect(drain(steelCharge, 5, null)).toBe(-9)
    expect(drain({ ...steelCharge, polarity: 'madurai' }, 5, 'madurai')).toBe(-18)
  })

  it('capacidade usa rank 30, potencializador e aura', () => {
    const data: BuildData = {
      reactor: true,
      slots: {
        aura: { mod: steelCharge.unique_name, rank: 5, polarity: null },
        '0': { mod: vitality.unique_name, rank: 10, polarity: 'vazarin' },
      },
    }
    const cap = capacity(volt, data, modMap(steelCharge, vitality))
    expect(cap).toEqual({ total: 69, used: 6, free: 63, forma: 1 })
    expect(capacity(volt, { reactor: false, slots: {} }, modMap()).total).toBe(30)
  })

  it('rank acima do máximo do mod é limitado', () => {
    const data: BuildData = { reactor: false, slots: { '0': { mod: pointStrike.unique_name, rank: 99, polarity: null } } }
    expect(placed(data, 'primary', modMap(pointStrike))[0].rank).toBe(5)
  })
})

describe('atributos', () => {
  it('warframe: Vitality multiplica a saúde base e Streamline a eficiência', () => {
    const data: BuildData = {
      reactor: true,
      slots: {
        '0': { mod: vitality.unique_name, rank: 10, polarity: null },
        '1': { mod: streamline.unique_name, rank: 5, polarity: null },
      },
    }
    const rows = computeStats(volt, placed(data, 'warframe', modMap(vitality, streamline)))
    expect(value(rows, 'health')).toBeCloseTo(270 * 5.4)
    expect(value(rows, 'ability_efficiency')).toBeCloseTo(1.3)
    expect(value(rows, 'shield_capacity')).toBe(455)
  })

  it('arma: Serration e Point Strike; efeito condicional não entra', () => {
    const data: BuildData = {
      reactor: true,
      slots: {
        '0': { mod: serration.unique_name, rank: 10, polarity: null },
        '1': { mod: pointStrike.unique_name, rank: 5, polarity: null },
        exilus: { mod: aimed.unique_name, rank: 5, polarity: null },
      },
    }
    const rows = computeStats(braton, placed(data, 'primary', modMap(serration, pointStrike, aimed)))
    expect(value(rows, 'total_damage')).toBeCloseTo(24 * 2.65)
    expect(value(rows, 'critical_chance')).toBeCloseTo(0.12 * 2.5)
  })

  it('elementos combinam na ordem dos slots', () => {
    const data: BuildData = {
      reactor: true,
      slots: {
        '0': { mod: hellfire.unique_name, rank: 5, polarity: null },
        '1': { mod: cryoRounds.unique_name, rank: 5, polarity: null },
      },
    }
    const dmg = damageBreakdown(braton, placed(data, 'primary', modMap(hellfire, cryoRounds)))
    expect(dmg.blast).toBeCloseTo(24 * 0.9 * 2)
    expect(dmg.heat).toBeUndefined()
    expect(dmg.impact).toBeCloseTo(7.92)
  })

  it('formata valores', () => {
    expect(formatStat(0.3, 'pct')).toBe('30%')
    expect(formatStat(2, 'mult')).toBe('2x')
    expect(formatStat(1.5, 'sec')).toBe('1,5s')
  })

  it('texto do mod sem as tags de cor', () => {
    const m = { ...hellfire, level_stats: [['+15% <DT_FIRE_COLOR>Heat']] }
    expect(modText(m, 0)).toEqual(['+15% Heat'])
  })
})
