import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import { mockFetch } from './test/fetch'

describe('App', () => {
  it('mostra o status da API e a tabela de warframes', async () => {
    mockFetch({
      '/api/health': { status: 'ok', version: '0.1.0' },
      '/api/warframes': [{ name: 'Excalibur', health: 270, shield: 270, armor: 225, energy: 100 }],
    })
    render(<App />)

    expect(await screen.findByText('API: ok v0.1.0')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Excalibur' })).toBeInTheDocument()
  })

  it('mostra erro quando a API está offline', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Failed to fetch'))
    render(<App />)

    expect(await screen.findByText(/Erro ao falar com a API/)).toBeInTheDocument()
    expect(screen.getByText('API: offline')).toBeInTheDocument()
  })
})
