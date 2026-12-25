import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { STORAGE_KEY, progress } from '../lib/progress'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'
import type { MasteryCatalog, MasteryItem } from '../types'

const item = (unique_name: string, name: string, over: Partial<MasteryItem> = {}): MasteryItem => ({
  unique_name, name, name_en: name, category: 'warframe', image: null, mastery_req: 0, weapon_class: null, max_rank: 30,
  mastery_xp: 6000, buildable: true, update: '0', regions: [], ...over,
})
const VOLT_PRIME = '/Lotus/Powersuits/Volt/VoltPrime'
const STARTER_WEAPONS = [
  ['Rifle/Rifle', 'Braton'],
  ['Pistol/Pistol', 'Lato'],
  ['Melee/LongSword/LongSword', 'Skana'],
  ['Bows/HuntingBow', 'Paris'],
  ['ThrowingWeapons/Kunai', 'Kunai'],
  ['Melee/Staff/Staff', 'Bo'],
]
const catalog: MasteryCatalog = {
  updates: [{ id: '45', name: 'Warframe: Tau', number: '45', released: '2026-12-09' }],
  items: [
    item('/Lotus/Powersuits/Volt/Volt', 'Volt'),
    item(VOLT_PRIME, 'Volt Prime'),
    ...STARTER_WEAPONS.map(([id, name]) => item(`/Lotus/Weapons/Tenno/${id}`, name, { mastery_xp: 3000 })),
    item('/Lotus/Powersuits/Brysko', 'Brysko', { update: '45' }),
  ],
  nodes: [{ id: 'SolNode63', name: 'Mantle', planet: 'Earth', mission_type: 'Capture', mastery_xp: 24, min_level: 1, max_level: 3 }],
}
const headline = () => screen.queryByRole('heading', { level: 1, name: 'Saiba o que falta para o seu próximo MR' })

beforeEach(() => {
  localStorage.clear()
  progress.reload()
})

describe('Página inicial', () => {
  it('a demonstração marca de verdade e não tira o visitante da página', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/')
    const demo = within(await screen.findByRole('region', { name: 'Experimente' }))
    // só os itens iniciais, com as duas armas de cada categoria
    for (const [, name] of STARTER_WEAPONS) expect(demo.getByRole('button', { name: `Mestrei ${name}` })).toBeInTheDocument()
    expect(demo.queryByRole('button', { name: 'Mestrei Volt Prime' })).not.toBeInTheDocument()
    fireEvent.click(demo.getByRole('button', { name: 'Mestrei Volt' }))
    await waitFor(() => expect(demo.getByRole('status')).toHaveTextContent('6.000 XP · MR 1'))
    expect(headline()).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('link', { name: 'Começar agora' })[0])
    const summary = await screen.findByRole('region', { name: 'Resumo' })
    expect(within(summary).getByText('6.000')).toBeInTheDocument()
  })

  it('mostra o exemplo de drops, os planetas e o último update', async () => {
    mockFetch({ '/api/mastery': catalog, [`/api/drops?for=${encodeURIComponent(VOLT_PRIME)}`]: { name: 'Volt Prime', items: [] } })
    renderAt('/')
    fireEvent.click(await screen.findByRole('button', { name: /Ver onde cai/ }))
    expect(screen.getByRole('dialog', { name: 'Volt Prime' })).toBeInTheDocument()
    expect(screen.getByText('Terra').closest('li')).toHaveTextContent('0/1')
    expect(screen.getByRole('button', { name: 'Brysko' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver este update' })).toHaveAttribute('href', '/updates?g=45')
  })

  it('quem já tem progresso vai para o Arsenal, mas ainda abre a página em Sobre', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, mr: null, items: { [VOLT_PRIME]: 'owned' }, mods: {} }))
    progress.reload()
    mockFetch({ '/api/mastery': catalog })
    renderAt('/')
    expect(await screen.findByRole('region', { name: 'Resumo' })).toBeInTheDocument()
    expect(headline()).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Sobre o site' }))
    expect(headline()).toBeInTheDocument()
  })

  it('sem os dados do jogo, o texto e o botão continuam', async () => {
    mockFetch({ '/api/mastery': () => ({ status: 502, body: { error: 'fora do ar' } }) })
    renderAt('/')
    expect(headline()).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Começar agora' })[0]).toHaveAttribute('href', '/arsenal')
  })
})
