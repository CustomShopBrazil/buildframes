import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LEGACY_STORAGE_KEY, STORAGE_KEY, parseProgress, progress, useProgress } from './progress'

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')

describe('progresso no navegador', () => {
  beforeEach(() => {
    localStorage.clear()
    progress.reload()
  })

  it('grava itens, mods e MR no localStorage', () => {
    progress.setItem('/Lotus/Powersuits/Volt/Volt', 'mastered')
    progress.setItem('/Lotus/Weapons/Tenno/Rifle/Rifle', 'owned')
    progress.setMod('/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod', true)
    progress.setMr(12)
    const s = stored()
    expect(s.items).toEqual({ '/Lotus/Powersuits/Volt/Volt': 'mastered', '/Lotus/Weapons/Tenno/Rifle/Rifle': 'owned' })
    expect(s.mods).toEqual({ '/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod': true })
    expect(s.mr).toBe(12)
    expect(s.updated_at).toBeTruthy()

    progress.setItem('/Lotus/Weapons/Tenno/Rifle/Rifle', null)
    progress.setMod('/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod', false)
    expect(Object.keys(stored().items)).toEqual(['/Lotus/Powersuits/Volt/Volt'])
    expect(stored().mods).toEqual({})
  })

  describe('parts', () => {
    const VOLT = '/Lotus/Powersuits/Volt/Volt'
    const all = ['/B', '/Chassis', '/Systems']

    it('checking the last part marks the item as owned', () => {
      progress.setPart(VOLT, '/B', true, all)
      progress.setPart(VOLT, '/Systems', true, all)
      expect(progress.get().parts).toEqual({ [VOLT]: ['/B', '/Systems'] })
      expect(progress.get().items).toEqual({})
      progress.setPart(VOLT, '/Chassis', true, all)
      expect(progress.get().items).toEqual({ [VOLT]: 'owned' })
      expect(progress.get().parts).toEqual({})
    })

    it('an owned item has every part, and unchecking one leaves the others', () => {
      progress.setItem(VOLT, 'owned')
      progress.setPart(VOLT, '/B', false, all)
      expect(progress.get().items).toEqual({})
      expect(progress.get().parts).toEqual({ [VOLT]: ['/Chassis', '/Systems'] })
      progress.setPart(VOLT, '/Chassis', false, all)
      progress.setPart(VOLT, '/Systems', false, all)
      expect(progress.get().parts).toEqual({})
    })

    it('mastery is not lost by unchecking a part', () => {
      progress.setItem(VOLT, 'mastered')
      progress.setPart(VOLT, '/B', false, all)
      expect(progress.get().items).toEqual({ [VOLT]: 'mastered' })
    })

    it('goes into the backup, and bad data is ignored', () => {
      progress.setPart(VOLT, '/B', true, all)
      const copy = progress.exportJson()
      progress.reset()
      expect(progress.importJson(copy).parts).toEqual({ [VOLT]: ['/B'] })
      const parts = { '/A': ['/x', '/x', 3, 'y'], '/Owned': ['/x'], '/Empty': [], '/Bad': 'x' }
      expect(parseProgress({ version: 1, items: { '/Owned': 'owned' }, mods: {}, parts }).parts).toEqual({ '/A': ['/x'] })
    })
  })

  it('volta ao recarregar a página', () => {
    progress.setItem('/Lotus/Powersuits/Volt/Volt', 'owned')
    progress.reload()
    expect(progress.get().items['/Lotus/Powersuits/Volt/Volt']).toBe('owned')
  })

  it('migra o progresso salvo com o nome antigo do site', () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify({ version: 1, mr: 7, items: { '/Lotus/A': 'owned' }, mods: {} }))
    progress.reload()
    expect(progress.get()).toMatchObject({ mr: 7, items: { '/Lotus/A': 'owned' } })
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull()
    expect(stored().mr).toBe(7)
  })

  it('dado corrompido no navegador vira progresso vazio', () => {
    localStorage.setItem(STORAGE_KEY, '{quebrado')
    progress.reload()
    expect(progress.get().items).toEqual({})
  })

  it('importa só entradas válidas e recusa arquivo estranho', () => {
    const p = parseProgress({
      version: 1,
      mr: 99,
      items: { '/Lotus/A': 'mastered', '/Lotus/B': 'talvez', semBarra: 'owned' },
      mods: { '/Lotus/M': true, '/Lotus/N': 'sim' },
    })
    expect(p.items).toEqual({ '/Lotus/A': 'mastered' })
    expect(p.mods).toEqual({ '/Lotus/M': true })
    expect(p.mr).toBeNull()
    expect(() => progress.importJson('{"version":2,"items":{},"mods":{}}')).toThrow()
    expect(() => progress.importJson('[]')).toThrow()

    progress.importJson(JSON.stringify({ version: 1, mr: 5, items: { '/Lotus/A': 'owned' }, mods: {} }))
    expect(progress.get()).toMatchObject({ mr: 5, items: { '/Lotus/A': 'owned' } })
    expect(JSON.parse(progress.exportJson()).items).toEqual({ '/Lotus/A': 'owned' })
  })

  it('o hook atualiza a tela, inclusive quando outra aba muda', () => {
    const { result } = renderHook(() => useProgress())
    act(() => progress.setItem('/Lotus/A', 'owned'))
    expect(result.current.items).toEqual({ '/Lotus/A': 'owned' })

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, mr: null, items: { '/Lotus/B': 'mastered' }, mods: {} }))
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })
    expect(result.current.items).toEqual({ '/Lotus/B': 'mastered' })
  })

  it('avisa quando o navegador não deixa gravar', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    progress.setMr(3)
    expect(progress.isPersisted()).toBe(false)
    expect(progress.get().mr).toBe(3)
    spy.mockRestore()
    progress.setMr(4)
    expect(progress.isPersisted()).toBe(true)
  })

  it('guarda o mapa e os Intrínsecos, e ignora valores inválidos', () => {
    progress.setNodes('steel', ['SolNode27'], true)
    progress.importJson(progress.exportJson())
    expect(progress.get().steel).toEqual({ SolNode27: true })
    const p = parseProgress({ version: 1, items: {}, mods: {}, nodes: { A: true, B: 1 }, steel: 'x', intrinsics: { tactical: 10, command: 11 } })
    expect([p.nodes, p.steel, p.intrinsics]).toEqual([{ A: true }, {}, { tactical: 10 }])
  })
})

describe('pets that come with a warframe', () => {
  const BRYSKO = '/Lotus/Powersuits/Brysko/Brysko'
  const LAIKA = '/Lotus/Powersuits/Brysko/Hound/BryskoHoundSuit'
  beforeEach(() => progress.reset())

  it('are owned and lost together with it, but mastered on their own', () => {
    progress.setItem(BRYSKO, 'mastered')
    expect(progress.get().items).toEqual({ [BRYSKO]: 'mastered', [LAIKA]: 'owned' })
    progress.setItem(BRYSKO, null)
    expect(progress.get().items).toEqual({})

    progress.setItem(LAIKA, 'mastered')
    progress.setItem(BRYSKO, 'owned')
    progress.setItem(BRYSKO, null)
    expect(progress.get().items).toEqual({ [LAIKA]: 'mastered' })
  })

  it('are owned when the last part of the warframe is checked', () => {
    progress.setPart(BRYSKO, '/a', true, ['/a', '/b'])
    expect(progress.get().items).toEqual({})
    progress.setPart(BRYSKO, '/b', true, ['/a', '/b'])
    expect(progress.get().items).toEqual({ [BRYSKO]: 'owned', [LAIKA]: 'owned' })
  })

  it('keep what the player chose when the warframe only changes status', () => {
    progress.setItem(BRYSKO, 'owned')
    progress.setItem(LAIKA, null)
    progress.setItem(BRYSKO, 'mastered')
    expect(progress.get().items).toEqual({ [BRYSKO]: 'mastered' })
  })
})
