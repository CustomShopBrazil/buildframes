import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'
import { braton, serration, pointStrike, steelCharge, streamline, vitality, volt } from '../test/data'
import type { ArsenalItem, Build } from '../types'

const arsenal: ArsenalItem[] = [
  { unique_name: volt.unique_name, name: 'Volt', category: 'warframe', image: 'https://img/volt.png', mastery_req: 0, weapon_class: null },
  { unique_name: '/Lotus/Powersuits/Mag/Mag', name: 'Mag', category: 'warframe', image: null, mastery_req: 0, weapon_class: null },
  { unique_name: braton.unique_name, name: 'Braton', category: 'primary', image: null, mastery_req: 0, weapon_class: 'rifle' },
]
const enc = encodeURIComponent
/** Card do mod na lista (não o slot). */
const card = (name: string) =>
  screen.getAllByRole('button').find((b) => b.classList.contains('mod-card') && b.querySelector('.name')?.textContent === name)!

describe('Arsenal', () => {
  it('lista por categoria e busca pelo nome', async () => {
    mockFetch({ '/api/arsenal': arsenal })
    renderAt('/')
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
    renderAt('/')
    expect(await screen.findByRole('alert')).toHaveTextContent('data_warframe indisponível')
  })
})

describe('Página do item', () => {
  it('mostra atributos, habilidades sem marcações e builds', async () => {
    const withTags = { ...volt, abilities: [{ unique_name: '/A', name: 'Escudo', description: 'Dano <DT_ELECTRICITY_COLOR>Elétrico' }] }
    mockFetch({
      [`/api/items${volt.unique_name}`]: withTags,
      [`/api/builds?item=${enc(volt.unique_name)}`]: [{ id: 'b1', name: 'Volt tanque' }],
    })
    renderAt(`/item?u=${enc(volt.unique_name)}`)
    expect(await screen.findByRole('heading', { name: 'Volt' })).toBeInTheDocument()
    expect(screen.getByText('Dano Elétrico')).toBeInTheDocument()
    expect(screen.getByText('455')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Volt tanque' })).toHaveAttribute('href', '/build/b1')
    expect(screen.getByRole('link', { name: 'Montar build' })).toHaveAttribute('href', `/build/new?u=${enc(volt.unique_name)}`)
  })

  it('arma mostra dano por tipo', async () => {
    mockFetch({ [`/api/items${braton.unique_name}`]: braton, [`/api/builds?item=${enc(braton.unique_name)}`]: [] })
    renderAt(`/item?u=${enc(braton.unique_name)}`)
    expect(await screen.findByText('Corte')).toBeInTheDocument()
    expect(screen.getByText('Nenhuma build ainda para Braton.')).toBeInTheDocument()
  })
})

describe('Editor de builds', () => {
  const routes = (extra: Record<string, unknown> = {}) => ({
    [`/api/items${volt.unique_name}`]: volt,
    [`/api/mods?for=${enc(volt.unique_name)}`]: [vitality, streamline, steelCharge],
    ...extra,
  })

  it('equipa mods por clique, usa a aura e salva', async () => {
    let posted: unknown
    mockFetch(
      routes({
        'POST /api/builds': (init: RequestInit) => {
          posted = JSON.parse(String(init.body))
          return { status: 201, body: { id: 'new-id', ...(posted as object) } }
        },
      }),
    )
    renderAt(`/build/new?u=${enc(volt.unique_name)}`)
    const capacity = await screen.findByLabelText('Capacidade livre')
    expect(capacity).toHaveTextContent('60/60')

    fireEvent.click(card('Vitality'))
    expect(screen.getByRole('button', { name: 'Slot 1: Vitality' })).toBeInTheDocument()
    expect(capacity).toHaveTextContent('48/60')

    // aura vai sozinha para o slot de aura e soma capacidade
    fireEvent.click(card('Steel Charge'))
    expect(screen.getByRole('button', { name: 'Aura: Steel Charge' })).toBeInTheDocument()
    expect(capacity).toHaveTextContent('57/69')

    // mod repetido é recusado
    fireEvent.click(card('Vitality'))
    expect(await screen.findByRole('status')).toHaveTextContent('já está equipado')

    // Forma vazarin no slot do Vitality: dreno cai pela metade
    fireEvent.click(screen.getByRole('button', { name: 'Slot 1: Vitality' }))
    fireEvent.click(screen.getByRole('button', { name: 'Vazarin' }))
    expect(capacity).toHaveTextContent('63/69')
    expect(screen.getByText('1.458')).toBeInTheDocument() // +440% de saúde nos dados de teste

    fireEvent.change(screen.getByRole('slider'), { target: { value: '0' } })
    expect(capacity).toHaveTextContent('68/69')

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(posted).toBeDefined())
    expect(posted).toMatchObject({ item_unique_name: volt.unique_name, data: { reactor: true } })
    expect(await screen.findByRole('status')).toHaveTextContent('Build salva')
  })

  it('slot de aura filtra a lista e o potencializador dobra a capacidade', async () => {
    mockFetch(routes())
    renderAt(`/build/new?u=${enc(volt.unique_name)}`)
    await screen.findByLabelText('Capacidade livre')
    fireEvent.click(screen.getByRole('button', { name: 'Aura vazio' }))
    const list = screen.getByRole('heading', { name: /Mods compatíveis/ }).parentElement!
    expect(within(list).getByText('Mods compatíveis (1)')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(/Orokin Reactor/))
    expect(screen.getByLabelText('Capacidade livre')).toHaveTextContent('30/30')
  })

  it('abre uma build salva e atualiza com PUT', async () => {
    const saved: Build = {
      id: 'b1',
      name: 'Braton crítico',
      item_unique_name: braton.unique_name,
      item_name: 'Braton',
      item_category: 'primary',
      data: { reactor: true, slots: { '0': { mod: serration.unique_name, rank: 10, polarity: 'madurai' } } },
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    }
    const put = vi.fn(() => ({ body: saved }))
    mockFetch({
      '/api/builds/b1': saved,
      [`/api/items${braton.unique_name}`]: braton,
      [`/api/mods?for=${enc(braton.unique_name)}`]: [serration, pointStrike],
      'PUT /api/builds/b1': put,
    })
    renderAt('/build/b1')
    expect(await screen.findByDisplayValue('Braton crítico')).toBeInTheDocument()
    expect(screen.getByLabelText('Capacidade livre')).toHaveTextContent('53/60')
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Buscar mod'), { target: { value: 'crít' } })
    fireEvent.change(screen.getByLabelText('Buscar mod'), { target: { value: 'point' } })
    fireEvent.click(card('Point Strike'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(put).toHaveBeenCalled())
  })

  it('build inexistente mostra erro', async () => {
    mockFetch({ '/api/builds/x': () => ({ status: 404, body: { error: 'build não encontrado' } }) })
    renderAt('/build/x')
    expect(await screen.findByRole('alert')).toHaveTextContent('build não encontrado')
  })
})

describe('Minhas builds', () => {
  it('lista e exclui', async () => {
    const list = [{ id: 'b1', name: 'Volt tanque', item_unique_name: volt.unique_name, item_name: 'Volt', item_category: 'warframe', updated_at: '2026-12-01T00:00:00Z' }]
    let deleted = false
    mockFetch({
      '/api/builds': () => ({ body: deleted ? [] : list }),
      '/api/arsenal': arsenal,
      'DELETE /api/builds/b1': () => {
        deleted = true
        return { status: 204 }
      },
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderAt('/builds')
    expect(await screen.findByText('Volt tanque')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Volt tanque' }))
    expect(await screen.findByText(/Nenhuma build salva/)).toBeInTheDocument()
  })

  it('rota desconhecida', () => {
    mockFetch({})
    renderAt('/nao-existe')
    expect(screen.getByText('Página não encontrada.')).toBeInTheDocument()
  })
})
