import { vi } from 'vitest'

/** Substitui o fetch global: cada rota responde com o JSON informado. */
export function mockFetch(routes: Record<string, unknown>, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!(url in routes)) return new Response('not found', { status: 404, statusText: 'Not Found' })
    return new Response(JSON.stringify(routes[url]), {
      status,
      statusText: status === 200 ? 'OK' : 'Error',
      headers: { 'Content-Type': 'application/json' },
    })
  })
}
