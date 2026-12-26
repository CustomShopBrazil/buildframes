import { waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch } from '../test/fetch'
import { SYNC_KEY, account } from './account'
import { mergeProgress, parseProgress, progress, progressKey, type Progress } from './progress'

const VOLT = '/Lotus/Powersuits/Volt/Volt'
const BRATON = '/Lotus/Weapons/Tenno/Rifle/Rifle'
const MAG = '/Lotus/Powersuits/Mag/Mag'

const make = (over: Partial<Progress> = {}): Progress => ({
  ...parseProgress({ version: 1, items: {}, mods: {} }),
  ...over,
})

type Db = { data: unknown; revision: number }

/** Servidor falso com revisão, como o back. */
function server(initial: Db = { data: null, revision: 0 }, me: unknown = { email: 'a@b.com' }) {
  const db = { ...initial }
  const puts: Progress[] = []
  const fetch = mockFetch({
    '/api/auth/me': typeof me === 'function' ? me : () => (me ? { body: me } : { status: 401, body: { error: 'entre' } }),
    '/api/progress': () => ({ body: { ...db } }),
    'PUT /api/progress': (init: RequestInit | undefined) => {
      const body = JSON.parse(String(init?.body)) as { data: Progress; revision: number }
      if (body.revision !== db.revision) return { status: 409, body: { ...db } }
      db.data = body.data
      db.revision++
      puts.push(body.data)
      return { body: { revision: db.revision } }
    },
    'POST /api/auth/verify': { email: 'a@b.com' },
    'POST /api/auth/logout': () => ({ status: 204 }),
    'DELETE /api/account': () => ({ status: 204 }),
  })
  return { db, puts, fetch }
}

const signedSync = () => {
  const a = account.get()
  return a.status === 'signed' ? a.sync : a.status
}

beforeEach(() => {
  localStorage.clear()
  progress.reload()
  account.reset()
})

describe('mergeProgress', () => {
  it('não perde nada que foi marcado em nenhum dos dois', () => {
    const a = make({
      mr: 5,
      items: { [VOLT]: 'mastered', [BRATON]: 'owned' },
      parts: { [MAG]: ['/p/1'] },
      mods: { '/m/1': true },
      nodes: { SolNode1: true },
      intrinsics: { tactical: 3 },
      updated_at: '2026-01-01T00:00:00Z',
    })
    const b = make({
      mr: 7,
      items: { [VOLT]: 'owned', [BRATON]: 'mastered' },
      parts: { [MAG]: ['/p/2'], [VOLT]: ['/p/3'] },
      mods: { '/m/2': true },
      steel: { SolNode2: true },
      intrinsics: { tactical: 1, piloting: 4 },
      updated_at: '2026-02-01T00:00:00Z',
    })
    const m = mergeProgress(a, b)
    expect(m.items).toEqual({ [VOLT]: 'mastered', [BRATON]: 'mastered' })
    // partes só de quem ainda não tem o item
    expect(m.parts).toEqual({ [MAG]: ['/p/1', '/p/2'] })
    expect(m.mods).toEqual({ '/m/1': true, '/m/2': true })
    expect([m.nodes, m.steel]).toEqual([{ SolNode1: true }, { SolNode2: true }])
    expect(m.intrinsics).toEqual({ tactical: 3, piloting: 4 })
    expect([m.mr, m.updated_at]).toEqual([7, '2026-02-01T00:00:00Z'])
    expect(mergeProgress(make(), make({ mr: 2 })).mr).toBe(2)
    expect(mergeProgress(make({ mr: 2 }), make()).mr).toBe(2)
  })

  it('a chave ignora a data e a ordem', () => {
    const a = make({ items: { [VOLT]: 'owned', [BRATON]: 'owned' }, updated_at: '2026-01-01T00:00:00Z' })
    const b = make({ items: { [BRATON]: 'owned', [VOLT]: 'owned' }, updated_at: null })
    expect(progressKey(a)).toBe(progressKey(b))
    expect(progressKey(a)).not.toBe(progressKey(make()))
  })
})

describe('sincronização da conta', () => {
  it('sem sessão fica anônimo e não chama o progresso', async () => {
    const { fetch } = server(undefined, null)
    account.start()
    await waitFor(() => expect(account.get().status).toBe('anon'))
    expect(fetch).not.toHaveBeenCalledWith('/api/progress', expect.anything())
  })

  it('no primeiro login junta o que está no navegador com a conta', async () => {
    progress.setItem(VOLT, 'mastered')
    const { db, puts } = server({ data: make({ items: { [BRATON]: 'owned' } }), revision: 3 })
    await account.verify('t'.repeat(64))
    await waitFor(() => expect(signedSync()).toBe('saved'))
    expect(progress.get().items).toEqual({ [VOLT]: 'mastered', [BRATON]: 'owned' })
    expect(puts).toHaveLength(1)
    expect(db.revision).toBe(4)
    expect(JSON.parse(localStorage.getItem(SYNC_KEY)!)).toMatchObject({ email: 'a@b.com', revision: 4 })
  })

  it('sem mudança local, o servidor manda: desmarcar em outro aparelho desmarca aqui', async () => {
    const { db } = server({ data: make({ items: { [VOLT]: 'owned' } }), revision: 1 })
    account.start()
    await waitFor(() => expect(signedSync()).toBe('saved'))
    expect(progress.get().items).toEqual({ [VOLT]: 'owned' })

    // outro aparelho tirou o Volt
    db.data = make()
    db.revision = 2
    account.reset()
    account.start()
    await waitFor(() => expect(progress.get().items).toEqual({}))
  })

  it('salva o que muda e, se outro aparelho salvou antes, junta e tenta de novo', async () => {
    const { db, puts } = server({ data: make({ items: { [VOLT]: 'owned' } }), revision: 1 })
    account.start()
    await waitFor(() => expect(signedSync()).toBe('saved'))

    // o celular salvou o Braton enquanto este navegador marcava o Mag
    db.data = make({ items: { [VOLT]: 'owned', [BRATON]: 'mastered' } })
    db.revision = 2
    progress.setItem(MAG, 'owned')
    expect(signedSync()).toBe('idle')
    await waitFor(() => expect(puts).toHaveLength(1), { timeout: 3000 })
    expect((db.data as Progress).items).toEqual({ [VOLT]: 'owned', [BRATON]: 'mastered', [MAG]: 'owned' })
    expect(progress.get().items).toEqual(db.data && (db.data as Progress).items)
    await waitFor(() => expect(signedSync()).toBe('saved'))
  })

  it('conta nova sem nada marcado não grava nada vazio', async () => {
    const { puts } = server()
    account.start()
    await waitFor(() => expect(signedSync()).toBe('saved'))
    expect(puts).toHaveLength(0)
  })

  it('sem internet avisa e tenta de novo depois', async () => {
    progress.setItem(VOLT, 'owned')
    const fetch = vi.spyOn(globalThis, 'fetch')
    fetch.mockImplementation(async (input) =>
      String(input) === '/api/auth/me' ? Response.json({ email: 'a@b.com' }) : Promise.reject(new TypeError('offline')),
    )
    account.start()
    await waitFor(() => expect(signedSync()).toBe('offline'))
    fetch.mockRestore()

    const { puts } = server()
    account.retry()
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0].items).toEqual({ [VOLT]: 'owned' })
  })

  it('sessão vencida volta para anônimo, e sair mantém o progresso aqui', async () => {
    progress.setItem(VOLT, 'owned')
    server({ data: make({ items: { [VOLT]: 'owned' } }), revision: 1 })
    account.start()
    await waitFor(() => expect(signedSync()).toBe('saved'))
    await account.signOut()
    expect(account.get().status).toBe('anon')
    expect(localStorage.getItem(SYNC_KEY)).toBeNull()
    expect(progress.get().items).toEqual({ [VOLT]: 'owned' })

    account.reset()
    mockFetch({ '/api/auth/me': { email: 'a@b.com' }, '/api/progress': () => ({ status: 401, body: { error: 'entre' } }) })
    account.start()
    await waitFor(() => expect(account.get().status).toBe('anon'))
  })
})
