import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LANG_KEY, setLang } from '../lib/i18n'
import { progress } from '../lib/progress'
import { mockFetch } from '../test/fetch'
import { mod, volt } from '../test/data'
import { renderAt } from '../test/render'

afterEach(() => {
  act(() => setLang('pt'))
  localStorage.clear()
  progress.reload()
})

const u = '/Lotus/Upgrades/Mods/Warframe/AvatarHealthMaxMod'
const pt = mod({ unique_name: u, name: 'Vitalidade', name_en: 'Vitality', type: 'WARFRAME', level_stats: [['+100% de Vida']] })
const en = mod({ ...pt, name: 'Vitality', level_stats: [['+100% Health']] })

describe('Idioma', () => {
  it('troca os textos do site e da DE, inclusive o nome do mod', async () => {
    mockFetch({ '/api/mods': [pt], '/api/mods?locale=en': [en], [`/api/drops?for=${encodeURIComponent(u)}`]: { name: 'Vitality', items: [] } })
    renderAt('/mods')
    fireEvent.click(await screen.findByText('Vitalidade'))
    expect(screen.queryByText('Vitality')).not.toBeInTheDocument()
    const drawer = screen.getByRole('dialog', { name: 'Vitalidade' })
    expect(within(drawer).getByText('+100% de Vida')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    // o painel aberto também troca
    expect(await within(drawer).findByText('+100% Health')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Vitality' })).toBe(drawer)
    expect(screen.queryByText('Vitalidade')).not.toBeInTheDocument()
    expect(within(drawer).getByRole('link', { name: 'Vitality on the official wiki' })).toHaveAttribute('href', 'https://wiki.warframe.com/w/Vitality')
    expect(within(drawer).getByText('Where to get it')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mastery' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem(LANG_KEY)).toBe('en')

    fireEvent.click(screen.getByRole('button', { name: 'Português' }))
    expect(await within(drawer).findByText('+100% de Vida')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('pt-BR')
  })

  it('maestria mostra e ordena pelo nome no idioma escolhido', async () => {
    const item = (id: string, name: string, name_en: string) => ({
      unique_name: id, name, name_en, category: 'primary', image: null, mastery_req: 0, weapon_class: 'rifle', max_rank: 30,
      mastery_xp: 3000, buildable: true, update: null, regions: [],
    })
    mockFetch({ '/api/mastery': { updates: [], nodes: [], items: [item('/B', 'Zarabatana', 'Arrow'), item('/A', 'Arco', 'Zebra')] } })
    renderAt('/')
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
