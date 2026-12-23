import { vi } from 'vitest'

type Handler = unknown | ((init: RequestInit | undefined) => { status?: number; body?: unknown })

/**
 * Substitui o fetch global. Cada chave é "MÉTODO url" ou só "url" (GET);
 * o valor é o JSON de resposta ou uma função que devolve { status, body }.
 */
export function mockFetch(routes: Record<string, Handler>, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const method = (init?.method ?? 'GET').toUpperCase()
    const key = `${method} ${url}` in routes ? `${method} ${url}` : method === 'GET' && url in routes ? url : null
    if (key === null) return new Response('not found', { status: 404, statusText: 'Not Found' })
    const handler = routes[key]
    const res = typeof handler === 'function' ? (handler as (i?: RequestInit) => { status?: number; body?: unknown })(init) : { body: handler }
    const code = res.status ?? status
    return new Response(code === 204 ? null : JSON.stringify(res.body), {
      status: code,
      statusText: code < 400 ? 'OK' : 'Error',
      headers: { 'Content-Type': 'application/json' },
    })
  })
}
