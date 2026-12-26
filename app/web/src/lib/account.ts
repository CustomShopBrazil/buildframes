/**
 * Conta do Tennos Path (nunca a conta Warframe): entra por link mágico no e-mail e mantém o
 * progresso igual em todos os dispositivos. Sem conta, nada muda: fica tudo no navegador.
 *
 * Sincronização: o servidor guarda o mesmo JSON do `localStorage` com uma `revision`.
 * - Sem mudança local desde a última sincronização, o que vem do servidor substitui o local
 *   (assim desmarcar num dispositivo também desmarca nos outros).
 * - Com mudança local (primeiro login neste navegador, ou marcou offline), os dois se juntam
 *   com `mergeProgress` e ninguém perde o que marcou.
 * - Ao salvar, o servidor recusa (409) se outro dispositivo salvou antes: junta e tenta de novo.
 */
import { useSyncExternalStore } from 'react'
import { ApiError, request } from '../api'
import { getLang } from './i18n'
import { hasProgress, mergeProgress, parseProgress, progress, progressKey, type Progress } from './progress'

export type SyncState = 'idle' | 'saving' | 'saved' | 'offline' | 'error'
export type AccountState =
  | { status: 'loading' }
  | { status: 'anon' }
  | { status: 'signed'; email: string; sync: SyncState }

/** Revisão e marcações da última sincronização deste navegador. */
export const SYNC_KEY = 'tennospath:sync:v1'
type Synced = { email: string; revision: number; key: string }

type Remote = { data: unknown; revision: number }

const SAVE_DELAY = 1000
/** Ao voltar para a aba, busca o que outros dispositivos salvaram, no máximo a cada 30 s. */
const PULL_EVERY = 30_000

let state: AccountState = { status: 'loading' }
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | undefined
let busy = false
let again = false
let lastPull = 0
let listening = false
let checking = false

function set(next: AccountState) {
  state = next
  for (const l of listeners) l()
}

function setSync(sync: SyncState) {
  if (state.status === 'signed' && state.sync !== sync) set({ ...state, sync })
}

function readSynced(email: string): Synced | null {
  try {
    const s = JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null') as Synced | null
    return s && s.email === email && typeof s.revision === 'number' && typeof s.key === 'string' ? s : null
  } catch {
    return null
  }
}

function writeSynced(s: Synced | null) {
  try {
    if (s) localStorage.setItem(SYNC_KEY, JSON.stringify(s))
    else localStorage.removeItem(SYNC_KEY)
  } catch {
    // sem armazenamento: na próxima vez junta com o servidor, sem perder nada
  }
}

const email = () => (state.status === 'signed' ? state.email : null)

/** Mudou algo aqui que o servidor ainda não tem? */
function dirty(local: Progress): boolean {
  const synced = readSynced(email() ?? '')
  return synced ? progressKey(local) !== synced.key : hasProgress(local)
}

function signedOut() {
  clearTimeout(timer)
  writeSynced(null)
  set({ status: 'anon' })
}

/** Erro de rede ou do servidor. 401 = a sessão acabou. */
function failed(e: unknown) {
  if (e instanceof ApiError && e.status === 401) signedOut()
  else setSync(e instanceof ApiError ? 'error' : 'offline')
}

/** Aplica o que o servidor tem e devolve se ainda falta mandar algo. */
function absorb(remote: Remote): boolean {
  const me = email()!
  if (remote.data === null) return hasProgress(progress.get())
  const theirs = parseProgress(remote.data)
  const local = progress.get()
  const next = dirty(local) ? mergeProgress(local, theirs) : theirs
  writeSynced({ email: me, revision: remote.revision, key: progressKey(theirs) })
  if (progressKey(next) !== progressKey(local)) progress.replace(next)
  return progressKey(next) !== progressKey(theirs)
}

async function pull() {
  if (state.status !== 'signed' || busy) return
  busy = true
  lastPull = Date.now()
  try {
    setSync('saving')
    const needsPush = absorb(await request<Remote>('/progress'))
    busy = false
    if (needsPush) await push()
    else setSync('saved')
  } catch (e) {
    busy = false
    failed(e)
  }
}

async function push() {
  if (state.status !== 'signed') return
  if (busy) {
    again = true
    return
  }
  busy = true
  try {
    for (let tries = 0; tries < 5; tries++) {
      const me = email()!
      const sent = progress.get()
      const revision = readSynced(me)?.revision ?? 0
      setSync('saving')
      try {
        const res = await request<{ revision: number }>('/progress', {
          method: 'PUT',
          body: JSON.stringify({ data: sent, revision }),
        })
        writeSynced({ email: me, revision: res.revision, key: progressKey(sent) })
        break
      } catch (e) {
        // outro dispositivo salvou antes: junta com o dele e tenta de novo
        if (!(e instanceof ApiError && e.status === 409 && e.body)) throw e
        if (!absorb(e.body as Remote)) break
      }
    }
    setSync(dirty(progress.get()) ? 'idle' : 'saved')
  } catch (e) {
    failed(e)
  } finally {
    busy = false
  }
  if (again) {
    again = false
    void push()
  }
}

function schedule() {
  if (state.status !== 'signed' || !dirty(progress.get())) return
  setSync('idle')
  clearTimeout(timer)
  timer = setTimeout(() => void push(), SAVE_DELAY)
}

/** Começa a seguir a sessão. Chamado pelo `App` ao abrir. */
function start() {
  if (!listening) listen()
  if (state.status !== 'loading' || checking) return
  checking = true
  request<{ email: string }>('/auth/me')
    .then(
      ({ email }) => {
        set({ status: 'signed', email, sync: 'idle' })
        void pull()
      },
      () => set({ status: 'anon' }),
    )
    .finally(() => {
      checking = false
    })
}

function listen() {
  listening = true
  progress.subscribe(schedule)
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void (dirty(progress.get()) ? push() : pull()))
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastPull > PULL_EVERY && !dirty(progress.get())) void pull()
    })
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useAccount(): AccountState {
  return useSyncExternalStore(subscribe, () => state)
}

export const account = {
  start,
  get: () => state,
  /** Manda o link para o e-mail. */
  requestLink: (to: string) =>
    request<void>('/auth/login', { method: 'POST', body: JSON.stringify({ email: to, lang: getLang() }) }),
  /** Troca o token do link pela sessão e junta o progresso daqui com o da conta. */
  async verify(token: string) {
    const { email } = await request<{ email: string }>('/auth/verify', { method: 'POST', body: JSON.stringify({ token }) })
    set({ status: 'signed', email, sync: 'idle' })
    await pull()
    return email
  },
  /** Sai só deste navegador. O progresso continua aqui. */
  async signOut() {
    await request<void>('/auth/logout', { method: 'POST' })
    signedOut()
  },
  /** Apaga a conta e o que estava no servidor. O progresso continua neste navegador. */
  async deleteAccount() {
    await request<void>('/account', { method: 'DELETE' })
    signedOut()
  },
  /** Tenta salvar agora (botão "tentar de novo"). */
  retry: () => void (dirty(progress.get()) ? push() : pull()),
  /** Volta ao estado inicial (testes). */
  reset() {
    clearTimeout(timer)
    busy = false
    again = false
    checking = false
    lastPull = 0
    state = { status: 'loading' }
  },
}
