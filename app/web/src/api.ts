import type { ArsenalItem, Build, BuildData, Category, Item, Mod } from './types'

export type Health = { status: string; version: string }

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  })
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) message = body.error
    } catch {
      // corpo sem JSON: fica a mensagem do status
    }
    throw new ApiError(res.status, message)
  }
  return (res.status === 204 ? undefined : res.json()) as Promise<T>
}

const q = encodeURIComponent

export type BuildInput = { name: string; item_unique_name: string; data: BuildData }

export const api = {
  health: () => request<Health>('/health'),
  arsenal: (category?: Category) =>
    request<ArsenalItem[]>(`/arsenal${category ? `?category=${category}` : ''}`),
  item: (uniqueName: string) => request<Item>(`/items${uniqueName}`),
  modsFor: (uniqueName: string) => request<Mod[]>(`/mods?for=${q(uniqueName)}`),
  builds: (item?: string) => request<Build[]>(`/builds${item ? `?item=${q(item)}` : ''}`),
  build: (id: string) => request<Build>(`/builds/${q(id)}`),
  createBuild: (input: BuildInput) =>
    request<Build>('/builds', { method: 'POST', body: JSON.stringify(input) }),
  updateBuild: (id: string, input: BuildInput) =>
    request<Build>(`/builds/${q(id)}`, { method: 'PUT', body: JSON.stringify(input) }),
  deleteBuild: (id: string) => request<void>(`/builds/${q(id)}`, { method: 'DELETE' }),
}
