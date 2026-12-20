import { describe, expect, it } from 'vitest'
import { api } from './api'
import { mockFetch } from './test/fetch'

describe('api', () => {
  it('busca o health em /api/health', async () => {
    const fetch = mockFetch({ '/api/health': { status: 'ok', version: '1.0.0' } })
    await expect(api.health()).resolves.toEqual({ status: 'ok', version: '1.0.0' })
    expect(fetch).toHaveBeenCalledWith('/api/health')
  })

  it('lança erro com o status quando a resposta não é ok', async () => {
    mockFetch({ '/api/warframes': [] }, 500)
    await expect(api.warframes()).rejects.toThrow('500')
  })
})
