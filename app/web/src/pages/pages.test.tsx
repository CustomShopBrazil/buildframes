import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { STORAGE_KEY, progress } from '../lib/progress'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'
import { braton, volt } from '../test/data'

const enc = encodeURIComponent

describe('Página do item', () => {
  it('mostra atributos, habilidades sem marcações, onde conseguir e a wiki', async () => {
    const withTags = { ...volt, abilities: [{ unique_name: '/A', name: 'Escudo', description: 'Dano <DT_ELECTRICITY_COLOR>Elétrico' }] }
    mockFetch({
      [`/api/items${volt.unique_name}`]: withTags,
      [`/api/drops?for=${enc(volt.unique_name)}`]: { name: 'Volt', items: [] },
    })
    renderAt(`/item?u=${enc(volt.unique_name)}`)
    expect(await screen.findByRole('heading', { name: 'Volt' })).toBeInTheDocument()
    expect(screen.getByText('Dano Elétrico')).toBeInTheDocument()
    expect(screen.getByText('455')).toBeInTheDocument()
    expect(screen.getByText('6.000 XP de maestria')).toBeInTheDocument()
    expect(await screen.findByText(/Mercado, da pesquisa do Dojo/)).toBeInTheDocument()
    const wiki = screen.getByRole('link', { name: 'Volt na wiki oficial' })
    expect(wiki).toHaveAttribute('href', 'https://wiki.warframe.com/w/Volt')
    expect(wiki).toHaveAttribute('target', '_blank')
    expect(screen.queryByText(/build/i)).not.toBeInTheDocument()
  })

  it('arma mostra atributos base e dano por tipo', async () => {
    mockFetch({
      [`/api/items${braton.unique_name}`]: braton,
      [`/api/drops?for=${enc(braton.unique_name)}`]: { name: 'Braton', items: [] },
    })
    renderAt(`/item?u=${enc(braton.unique_name)}`)
    expect(await screen.findByText('Corte')).toBeInTheDocument()
    expect(screen.getByText('12%')).toBeInTheDocument()
    expect(screen.getByText('1,6x')).toBeInTheDocument()
    expect(screen.getByText('2s')).toBeInTheDocument()
  })
})

describe('Navegação', () => {
  const empty = { updates: [], items: [], nodes: [] }

  it('Maestria tem Arsenal e Planetas no submenu, e Por região e Por update ficam ao lado', () => {
    mockFetch({ '/api/mastery': empty })
    renderAt('/mastery')
    const nav = within(screen.getByRole('navigation', { name: 'Principal' }))
    expect(nav.getAllByRole('link').map((a) => a.textContent)).toEqual(['Maestria', 'Por região', 'Por update'])

    const toggle = nav.getByRole('button', { name: 'Submenu de Maestria' })
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(nav.getAllByRole('link').map((a) => a.textContent)).toEqual(['Maestria', 'Arsenal', 'Planetas', 'Por região', 'Por update'])
    fireEvent.click(nav.getByRole('link', { name: 'Planetas' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Planetas e Steel Path' })).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(nav.getByRole('link', { name: 'Maestria' })).toHaveClass('active')

    fireEvent.click(toggle)
    fireEvent.keyDown(nav.getByRole('link', { name: 'Arsenal' }), { key: 'Escape' })
    expect(nav.queryByRole('link', { name: 'Arsenal' })).not.toBeInTheDocument()
    expect(toggle).toHaveFocus()

    fireEvent.click(nav.getByRole('link', { name: 'Por região' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Maestria por região' })).toBeInTheDocument()
    expect(nav.getByRole('link', { name: 'Por região' })).toHaveClass('active')
    expect(nav.getByRole('link', { name: 'Maestria' })).not.toHaveClass('active')

    fireEvent.click(nav.getByRole('link', { name: 'Por update' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Maestria por update' })).toBeInTheDocument()
    expect(nav.getByRole('link', { name: 'Maestria' })).not.toHaveClass('active')
  })

  it.each(['/about', '/mastery', '/arsenal', '/planets', '/regions', '/updates', '/nope'])('%s shows the fan project notice once', (path) => {
    mockFetch({})
    renderAt(path)
    expect(screen.getAllByText(/^Projeto de fã, sem vínculo com a Digital Extremes/)).toHaveLength(1)
  })

  it('/mods saiu do site e leva para a Maestria', () => {
    mockFetch({ '/api/mastery': empty })
    renderAt('/mods')
    expect(screen.getByRole('heading', { level: 1, name: 'Como ganhar maestria' })).toBeInTheDocument()
  })

  it('rota desconhecida (inclusive as antigas de build)', () => {
    mockFetch({})
    renderAt('/build/new')
    expect(screen.getByText('Página não encontrada.')).toBeInTheDocument()
  })
})

describe('Como ganhar maestria', () => {
  it('explica cada fonte dentro do lugar certo, com o progresso e o link', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, mr: null, items: { '/Lotus/A': 'mastered' }, mods: {}, steel: { N: true }, intrinsics: { tactical: 2 } }))
    progress.reload()
    const item = {
      unique_name: '/Lotus/A', name: 'A', name_en: 'A', category: 'primary', image: null, mastery_req: 0, weapon_class: null, max_rank: 30,
      mastery_xp: 3000, buildable: true, update: null, regions: [],
    }
    const node = { id: 'N', name: 'N', planet: 'Earth', mission_type: 'Capture', mastery_xp: 24, min_level: 1, max_level: 3 }
    mockFetch({ '/api/mastery': { updates: [], items: [item], nodes: [node] } })
    renderAt('/mastery')
    const place = (name: string) => within(screen.getByRole('region', { name }))
    expect(await place('Arsenal').findByText('1 de 1 itens mestrados')).toBeInTheDocument()
    expect(place('Arsenal').getByText('Necramechs').closest('li')).toHaveTextContent('8.000 XP')
    expect(place('Planetas').getByText('Junções').closest('li')).toHaveTextContent('1.000 XP')
    expect(place('Planetas').getByText('1 de 2 missões · 2 de 90 ranks de Intrínsecos')).toBeInTheDocument()
    expect(place('Por região').getByRole('link')).toHaveAttribute('href', '/regions')
    expect(screen.getByRole('link', { name: 'Mastery Rank' })).toHaveAttribute('href', 'https://wiki.warframe.com/w/Mastery_Rank')
    localStorage.clear()
    progress.reload()
  })
})
