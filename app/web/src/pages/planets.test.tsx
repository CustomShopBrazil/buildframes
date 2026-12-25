import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { progress } from '../lib/progress'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'
import type { MasteryCatalog, StarNode } from '../types'

const node = (id: string, name: string, planet: string, over: Partial<StarNode> = {}): StarNode => ({
  id, name, planet, mission_type: 'Capture', mastery_xp: 24, min_level: 1, max_level: 3, ...over,
})
const catalog: MasteryCatalog = {
  updates: [],
  items: [],
  nodes: [
    node('SolNode94', 'Suisei', 'Mercury', { mastery_xp: 7 }),
    node('SolNode63', 'Mantle', 'Earth'),
    node('EarthToVenusJunction', 'Venus Junction', 'Earth', { mission_type: 'Solar Rail Junction', mastery_xp: 1000 }),
  ],
}
const summary = () => screen.getByRole('region', { name: 'Resumo' })

beforeEach(() => {
  localStorage.clear()
  progress.reload()
})

describe('Planetas', () => {
  it('marca missões no mapa normal e no Steel Path em separado', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/planets')
    fireEvent.click(await screen.findByRole('checkbox', { name: /Mantle/ }))
    await waitFor(() => expect(summary()).toHaveTextContent('1 de 3 missões · 24 de 1.031 XP de maestria'))
    expect(screen.getByText('Junção')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Steel Path' }))
    expect(summary()).toHaveTextContent('0 de 3 missões')
    const earth = screen.getByRole('region', { name: 'Terra' })
    fireEvent.click(within(earth).getByRole('button', { name: 'Marcar tudo' }))
    expect(summary()).toHaveTextContent('2 de 3 missões · 1.024 de 1.031')
    expect(progress.get().nodes).toEqual({ SolNode63: true })
    expect(progress.get().steel).toEqual({ SolNode63: true, EarthToVenusJunction: true })
  })

  it('filtra por planeta e pelo que falta, e pede confirmação para desmarcar tudo', async () => {
    progress.setNodes('normal', ['SolNode63', 'EarthToVenusJunction'], true)
    mockFetch({ '/api/mastery': catalog })
    renderAt('/planets')
    const nav = await screen.findByRole('navigation', { name: 'Planetas' })
    // ordem do jogo, não a alfabética
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Todos2/3', 'Terra2/2', 'Mercúrio0/1'])

    const opener = screen.getByRole('button', { name: 'Desmarcar tudo' })
    const dialog = () => screen.getByRole('alertdialog', { name: 'Desmarcar Terra?' })
    opener.focus()
    fireEvent.click(opener)
    const cancel = within(dialog()).getByRole('button', { name: 'Cancelar' })
    expect(cancel).toHaveFocus()
    // Tab não sai do modal
    fireEvent.keyDown(cancel, { key: 'Tab' })
    expect(within(dialog()).getByRole('button', { name: 'Desmarcar tudo' })).toHaveFocus()
    fireEvent.keyDown(dialog(), { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
    fireEvent.click(opener)
    fireEvent.click(dialog().parentElement!) // fora do modal
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(Object.keys(progress.get().nodes)).toHaveLength(2)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar só o que falta' }))
    expect(screen.queryByRole('region', { name: 'Terra' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar só o que falta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Desmarcar tudo' }))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Desmarcar tudo' }))
    expect(progress.get().nodes).toEqual({})
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()

    fireEvent.click(within(nav).getByRole('button', { name: /^Mercúrio/ }))
    expect(screen.queryByRole('region', { name: 'Terra' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Mercúrio' })).toBeInTheDocument()
  })

  it('avisa em cada planeta quais missões não dão XP', async () => {
    const nodes = [...catalog.nodes, node('SolNode183', 'Vodyanoi', 'Sedna'), node('CeresToJupiterJunction', 'Jupiter Junction', 'Deimos'), node('TauNode200', 'Perita', 'Perita')]
    mockFetch({ '/api/mastery': { ...catalog, nodes } })
    renderAt('/planets')
    expect(await screen.findByRole('region', { name: 'Sedna' })).toHaveTextContent('Sem XP de maestria: Amarna, Sangeru (Dark Sectors).')
    expect(screen.getByRole('region', { name: 'Deimos' })).toHaveTextContent('Só a Junção conta.')
    // sem missões assim, sem aviso
    expect(screen.getByRole('region', { name: 'Perita (Tau)' })).not.toHaveTextContent('Sem XP')
  })

  it('soma os Intrínsecos por rank', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/planets?v=intrinsics')
    fireEvent.change(screen.getByRole('combobox', { name: /Pilotagem/ }), { target: { value: '4' } })
    expect(summary()).toHaveTextContent('4 de 90 ranks · 6.000 de 135.000 XP')
    fireEvent.change(screen.getByRole('combobox', { name: /Pilotagem/ }), { target: { value: '0' } })
    expect(progress.get().intrinsics).toEqual({})
  })
})
