import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { account } from '../lib/account'
import { progress } from '../lib/progress'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'

const VOLT = '/Lotus/Powersuits/Volt/Volt'

beforeEach(() => {
  localStorage.clear()
  progress.reload()
  account.reset()
})

describe('Conta', () => {
  it('pede o link pelo e-mail e avisa que não é a conta Warframe', async () => {
    let sent: unknown = null
    mockFetch({
      '/api/auth/me': () => ({ status: 401, body: { error: 'entre' } }),
      'POST /api/auth/login': (init: RequestInit | undefined) => {
        sent = JSON.parse(String(init?.body))
        return { status: 204 }
      },
    })
    renderAt('/privacy')
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Entrar para sincronizar' }))
    expect(dialog.getByText(/separada da sua conta Warframe/)).toBeInTheDocument()
    fireEvent.change(dialog.getByLabelText('Seu e-mail'), { target: { value: 'tenno@exemplo.com' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Mandar link' }))
    expect(await screen.findByRole('dialog', { name: 'Veja seu e-mail' })).toHaveTextContent('tenno@exemplo.com')
    expect(sent).toEqual({ email: 'tenno@exemplo.com', lang: 'pt' })
  })

  it('explica quando o servidor recusa o pedido', async () => {
    mockFetch({
      '/api/auth/me': () => ({ status: 401, body: {} }),
      'POST /api/auth/login': () => ({ status: 429, body: { error: 'muitos' } }),
    })
    renderAt('/privacy')
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar' }))
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.change(dialog.getByLabelText('Seu e-mail'), { target: { value: 'a@b.com' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Mandar link' }))
    expect(await dialog.findByText(/Muitos pedidos seguidos/)).toBeInTheDocument()
  })

  it('o link do e-mail entra com um clique e junta o progresso daqui', async () => {
    progress.setItem(VOLT, 'owned')
    let saved: unknown = null
    mockFetch({
      '/api/auth/me': () => ({ status: 401, body: {} }),
      'POST /api/auth/verify': { email: 'tenno@exemplo.com' },
      '/api/progress': { data: null, revision: 0 },
      'PUT /api/progress': (init: RequestInit | undefined) => {
        saved = JSON.parse(String(init?.body))
        return { body: { revision: 1 } }
      },
    })
    renderAt(`/login?token=${'a'.repeat(64)}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('heading', { name: 'Pronto, você entrou' })).toBeInTheDocument()
    expect(screen.getByText(/tenno@exemplo.com/)).toBeInTheDocument()
    await waitFor(() => expect(saved).toMatchObject({ revision: 0, data: { items: { [VOLT]: 'owned' } } }))
    expect(screen.getByRole('button', { name: 'Conta' })).toBeInTheDocument()
  })

  it('link vencido oferece pedir outro', async () => {
    mockFetch({
      '/api/auth/me': () => ({ status: 401, body: {} }),
      'POST /api/auth/verify': () => ({ status: 400, body: { error: 'link inválido' } }),
    })
    renderAt(`/login?token=${'a'.repeat(64)}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Pedir outro link' }))
    expect(screen.getByRole('dialog', { name: 'Entrar para sincronizar' })).toBeInTheDocument()
  })

  it('sem token, a página já diz que o link não vale', async () => {
    mockFetch({ '/api/auth/me': () => ({ status: 401, body: {} }) })
    renderAt('/login')
    expect(screen.getByRole('heading', { name: 'Esse link não vale mais' })).toBeInTheDocument()
  })

  it('conectado mostra a sincronização, sai e apaga a conta', async () => {
    let deleted = false
    mockFetch({
      '/api/auth/me': { email: 'tenno@exemplo.com' },
      '/api/progress': { data: null, revision: 0 },
      'POST /api/auth/logout': () => ({ status: 204 }),
      'DELETE /api/account': () => {
        deleted = true
        return { status: 204 }
      },
    })
    renderAt('/privacy')
    fireEvent.click(await screen.findByRole('button', { name: 'Conta' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Sua conta' }))
    expect(dialog.getByText('tenno@exemplo.com')).toBeInTheDocument()
    await waitFor(() => expect(dialog.getByRole('status')).toHaveTextContent('Sincronizado'))

    fireEvent.click(dialog.getByRole('button', { name: 'Apagar conta' }))
    const confirm = within(screen.getByRole('alertdialog', { name: 'Apagar a conta?' }))
    fireEvent.click(confirm.getByRole('button', { name: 'Apagar conta' }))
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(deleted).toBe(true)
  })

  it('o salvar progresso oferece entrar, e a página de privacidade diz o que fica guardado', async () => {
    mockFetch({ '/api/auth/me': () => ({ status: 401, body: {} }) })
    renderAt('/privacy')
    expect(screen.getByRole('heading', { name: 'Privacidade' })).toBeInTheDocument()
    expect(screen.getByText(/Não pedimos nem guardamos o login ou a senha/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar progresso' }))
    const backup = within(screen.getByRole('dialog', { name: 'Salvar seu progresso' }))
    fireEvent.click(await backup.findByRole('button', { name: 'Entrar' }))
    expect(screen.getByRole('dialog', { name: 'Entrar para sincronizar' })).toBeInTheDocument()
  })
})
