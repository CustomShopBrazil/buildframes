/**
 * Progresso do jogador (o que tem, o que já mestrou, os mods coletados), salvo só
 * neste navegador (`localStorage`), sem login. Exportar/importar serve de backup.
 */
import { useSyncExternalStore } from 'react'

export type ItemStatus = 'owned' | 'mastered'

export type Progress = {
  version: 1
  /** MR atual no jogo, informado pelo jogador (para avisar itens bloqueados). */
  mr: number | null
  /** uniqueName → status. Ausente = não tem. */
  items: Record<string, ItemStatus>
  /** uniqueName dos mods que o jogador tem. */
  mods: Record<string, true>
  updated_at: string | null
}

export const STORAGE_KEY = 'tennospath:progress:v1'
/** Chave de quando o site se chamava BuildsFrame: migrada na primeira leitura. */
export const LEGACY_STORAGE_KEY = 'buildsframe:progress:v1'

const empty = (): Progress => ({ version: 1, mr: null, items: {}, mods: {}, updated_at: null })

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Valida o JSON (salvo ou importado). Erro = formato inválido. */
export function parseProgress(value: unknown): Progress {
  if (!isObject(value) || value.version !== 1 || !isObject(value.items) || !isObject(value.mods)) {
    throw new Error('arquivo de progresso inválido')
  }
  const items: Record<string, ItemStatus> = {}
  for (const [k, v] of Object.entries(value.items)) {
    if (k.startsWith('/') && (v === 'owned' || v === 'mastered')) items[k] = v
  }
  const mods: Record<string, true> = {}
  for (const [k, v] of Object.entries(value.mods)) if (k.startsWith('/') && v === true) mods[k] = true
  const mr = typeof value.mr === 'number' && Number.isInteger(value.mr) && value.mr >= 0 && value.mr <= 60 ? value.mr : null
  return {
    version: 1,
    mr,
    items,
    mods,
    updated_at: typeof value.updated_at === 'string' ? value.updated_at : null,
  }
}

function read(): Progress {
  try {
    let raw = localStorage.getItem(STORAGE_KEY)
    const legacy = raw === null ? localStorage.getItem(LEGACY_STORAGE_KEY) : null
    if (legacy !== null) {
      localStorage.setItem(STORAGE_KEY, legacy)
      localStorage.removeItem(LEGACY_STORAGE_KEY)
      raw = legacy
    }
    return raw ? parseProgress(JSON.parse(raw)) : empty()
  } catch {
    return empty()
  }
}

let current: Progress = read()
/** `false` quando o navegador recusou gravar (modo privado, cota cheia). */
let persisted = true
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

function write(next: Progress) {
  current = { ...next, updated_at: new Date().toISOString() }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
    persisted = true
  } catch {
    persisted = false
  }
  emit()
}

// outra aba mudou o progresso
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      current = read()
      emit()
    }
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, () => current)
}

export const progress = {
  get: () => current,
  isPersisted: () => persisted,
  /** `null` = não tem. Mestrado implica ter. */
  setItem(uniqueName: string, status: ItemStatus | null) {
    const items = { ...current.items }
    if (status) items[uniqueName] = status
    else delete items[uniqueName]
    write({ ...current, items })
  },
  setMod(uniqueName: string, owned: boolean) {
    const mods = { ...current.mods }
    if (owned) mods[uniqueName] = true
    else delete mods[uniqueName]
    write({ ...current, mods })
  },
  setMr(mr: number | null) {
    write({ ...current, mr })
  },
  /** JSON para baixar como backup. */
  exportJson: () => JSON.stringify(current, null, 2),
  /** Substitui o progresso pelo do arquivo. Lança erro se o formato for inválido. */
  importJson(text: string) {
    const next = parseProgress(JSON.parse(text))
    write(next)
    return next
  },
  reset() {
    write(empty())
  },
  /** Relê do `localStorage` (testes). */
  reload() {
    current = read()
    emit()
  },
}
