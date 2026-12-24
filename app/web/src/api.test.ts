import { describe, expect, it } from 'vitest'
import { api, ApiError } from './api'
import { mockFetch } from './test/fetch'

describe('api', () => {
  it('monta as URLs do back', async () => {
    const spy = mockFetch({
      '/api/drops?for=%2FLotus%2FX': { name: 'X', items: [] },
      '/api/drops?name=Axi%20A1%20Relic': { name: 'Axi A1 Relic', items: [] },
      '/api/items/Lotus/X': { name: 'X' },
      '/api/mods': [],
    })
    await api.drops('/Lotus/X')
    await api.dropsByName('Axi A1 Relic')
    await api.allMods()
    expect((await api.item('/Lotus/X')).name).toBe('X')
    expect(spy).toHaveBeenCalledTimes(4)
  })

  it('usa a mensagem de erro do back', async () => {
    mockFetch({ '/api/arsenal': () => ({ status: 502, body: { error: 'data_warframe indisponível' } }) })
    const err = await api.arsenal().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(502)
    expect((err as ApiError).message).toBe('data_warframe indisponível')
  })

  it('sem corpo JSON fica o status', async () => {
    mockFetch({})
    await expect(api.health()).rejects.toThrow('404 Not Found')
  })
})
