import { getLang } from './lib/i18n'
import type { ArsenalItem, Category, Drops, Item, MasteryCatalog, Mod } from './types'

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
/** O back responde em português por padrão. */
const locale = () => (getLang() === 'en' ? '?locale=en' : '')

export const api = {
  health: () => request<Health>('/health'),
  /** Sem idioma: só o nome é traduzido, e a resposta já traz os dois (`name` e `name_en`). */
  arsenal: (category?: Category) =>
    request<ArsenalItem[]>(`/arsenal${category ? `?category=${category}` : ''}`),
  item: (uniqueName: string) => request<Item>(`/items${uniqueName}${locale()}`),
  /** Todos os mods colecionáveis (um por nome). */
  allMods: () => request<Mod[]>(`/mods${locale()}`),
  /** Tudo que dá maestria, com update e regiões. Traz os dois nomes, como o arsenal. */
  mastery: () => request<MasteryCatalog>('/mastery'),
  /** Onde cai um warframe, arma (e suas partes) ou mod. */
  drops: (uniqueName: string) => request<Drops>(`/drops?for=${q(uniqueName)}`),
  /** Onde cai algo pelo nome em inglês da tabela (ex.: uma relíquia). */
  dropsByName: (name: string) => request<Drops>(`/drops?name=${q(name)}`),
}
