import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LANG_KEY, setLang } from '../lib/i18n'
import { progress } from '../lib/progress'
import { mockFetch } from '../test/fetch'
import { volt } from '../test/data'
import { renderAt } from '../test/render'

afterEach(() => {
  act(() => setLang('pt'))
  localStorage.clear()
  progress.reload()
})

const VITRICA = '/Lotus/Weapons/Vitrica'
const vitrica = {
  unique_name: VITRICA, name: 'Vítrica', name_en: 'Vitrica', category: 'melee', image: null, mastery_req: 0, weapon_class: null, max_rank: 30,
  mastery_xp: 3000, buildable: true, update: null, regions: [],
}

describe('Idioma', () => {
  it('começa em inglês e só fica em português se o usuário escolher', async () => {
    const fresh = async (saved: string | null) => {
      localStorage.clear()
      if (saved) localStorage.setItem(LANG_KEY, saved)
      vi.resetModules()
      return (await import('../lib/i18n')).getLang()
    }
    expect(await fresh(null)).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(await fresh('qualquer')).toBe('en')
    expect(await fresh('pt')).toBe('pt')
  })

  it('troca os textos do site e o nome do item, inclusive no painel aberto', async () => {
    mockFetch({
      '/api/mastery': { updates: [], nodes: [], items: [vitrica] },
      [`/api/drops?for=${encodeURIComponent(VITRICA)}`]: { name: 'Vitrica', items: [] },
    })
    renderAt('/arsenal')
    fireEvent.click(await screen.findByText('Vítrica'))
    const drawer = screen.getByRole('dialog', { name: 'Vítrica' })
    expect(within(drawer).getByText('Onde conseguir')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('dialog', { name: 'Vitrica' })).toBe(drawer)
    expect(screen.queryByText('Vítrica')).not.toBeInTheDocument()
    expect(within(drawer).getByRole('link', { name: 'Vitrica on the official wiki' })).toHaveAttribute('href', 'https://wiki.warframe.com/w/Vitrica')
    expect(within(drawer).getByText('Where to get it')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mastery' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem(LANG_KEY)).toBe('en')

    fireEvent.click(screen.getByRole('button', { name: 'Português' }))
    expect(screen.getByRole('dialog', { name: 'Vítrica' })).toBe(drawer)
    expect(document.documentElement.lang).toBe('pt-BR')
  })

  it('o arsenal mostra e ordena pelo nome no idioma escolhido', async () => {
    const item = (id: string, name: string, name_en: string) => ({
      unique_name: id, name, name_en, category: 'primary', image: null, mastery_req: 0, weapon_class: 'rifle', max_rank: 30,
      mastery_xp: 3000, buildable: true, update: null, regions: [],
    })
    mockFetch({ '/api/mastery': { updates: [], nodes: [], items: [item('/B', 'Zarabatana', 'Arrow'), item('/A', 'Arco', 'Zebra')] } })
    renderAt('/arsenal')
    const cards = (re: RegExp) => screen.getAllByRole('button', { name: re }).map((b) => b.getAttribute('aria-label'))
    await screen.findByText('Arco')
    expect(cards(/^Detalhes de/)).toEqual(['Detalhes de Arco', 'Detalhes de Zarabatana'])
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(cards(/^Details for/)).toEqual(['Details for Arrow', 'Details for Zebra'])
  })

  it('página do item em inglês usa o formato de número e o erro em inglês', async () => {
    act(() => setLang('en'))
    mockFetch({
      [`/api/items${volt.unique_name}?locale=en`]: volt,
      [`/api/drops?for=${encodeURIComponent(volt.unique_name)}`]: () => ({ status: 502, body: { error: 'data_warframe indisponível' } }),
    })
    renderAt(`/item?u=${encodeURIComponent(volt.unique_name)}`)
    expect(await screen.findByText('6,000 mastery XP')).toBeInTheDocument()
    expect(screen.getByText('Survivability')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load: game data is unavailable right now')
  })
})
