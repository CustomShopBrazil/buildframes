import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'
import { braton, volt } from '../test/data'
import type { ArsenalItem } from '../types'

const arsenal: ArsenalItem[] = [
  { unique_name: volt.unique_name, name: 'Volt', name_en: 'Volt', category: 'warframe', image: 'https://img/volt.png', mastery_req: 0, weapon_class: null, max_rank: 30 },
  { unique_name: '/Lotus/Powersuits/Mag/Mag', name: 'Mag', name_en: 'Mag', category: 'warframe', image: null, mastery_req: 0, weapon_class: null, max_rank: 30 },
  { unique_name: braton.unique_name, name: 'Braton', name_en: 'Braton', category: 'primary', image: null, mastery_req: 0, weapon_class: 'rifle', max_rank: 30 },
]
const enc = encodeURIComponent
describe('Arsenal', () => {
  it('lista por categoria e busca pelo nome', async () => {
    mockFetch({ '/api/arsenal': arsenal })
    renderAt('/arsenal')
    expect(await screen.findByText('Volt')).toBeInTheDocument()
    expect(screen.getByText('Mag')).toBeInTheDocument()
    expect(screen.queryByText('Braton')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'vo' } })
    expect(screen.queryByText('Mag')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Primárias/ }))
    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: '' } })
    expect(await screen.findByText('Braton')).toBeInTheDocument()
    expect(screen.getByText('Rifle · MR 0')).toBeInTheDocument()
  })

  it('mostra o erro quando o back falha', async () => {
    mockFetch({ '/api/arsenal': () => ({ status: 502, body: { error: 'data_warframe indisponível' } }) })
    renderAt('/arsenal')
    expect(await screen.findByRole('alert')).toHaveTextContent('data_warframe indisponível')
  })
})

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
  it('não tem mais builds e mostra o novo nome', () => {
    mockFetch({ '/api/arsenal': [] })
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Tennos Path' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Minhas builds' })).not.toBeInTheDocument()
  })

  it('rota desconhecida (inclusive as antigas de build)', () => {
    mockFetch({})
    renderAt('/build/new')
    expect(screen.getByText('Página não encontrada.')).toBeInTheDocument()
  })
})
