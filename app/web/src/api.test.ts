import { describe, expect, it } from 'vitest'
import { api, ApiError } from './api'
import { mockFetch } from './test/fetch'

describe('api', () => {
  it('monta as URLs do back', async () => {
    const spy = mockFetch({ '/api/mods?for=%2FLotus%2FX': [], '/api/items/Lotus/X': { name: 'X' } })
    await api.modsFor('/Lotus/X')
    expect((await api.item('/Lotus/X')).name).toBe('X')
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('usa a mensagem de erro do back', async () => {
    mockFetch({ 'POST /api/builds': () => ({ status: 400, body: { error: 'nome inválido' } }) })
    const err = await api.createBuild({ name: '', item_unique_name: '/X', data: { reactor: true, slots: {} } }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(400)
    expect(err.message).toBe('nome inválido')
  })

  it('sem corpo JSON fica o status', async () => {
    mockFetch({})
    await expect(api.health()).rejects.toThrow('404 Not Found')
  })

  it('DELETE com 204 não tenta ler JSON', async () => {
    mockFetch({ 'DELETE /api/builds/abc': () => ({ status: 204 }) })
    await expect(api.deleteBuild('abc')).resolves.toBeUndefined()
  })
})
