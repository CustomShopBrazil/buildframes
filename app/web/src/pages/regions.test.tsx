import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { progress } from '../lib/progress'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'
import type { MasteryCatalog, MasteryItem } from '../types'

const item = (name: string, over: Partial<MasteryItem>): MasteryItem => ({
  unique_name: `/Lotus/${name}`, name, name_en: name, category: 'primary', image: null, mastery_req: 0, weapon_class: 'rifle',
  max_rank: 30, mastery_xp: 3000, buildable: true, update: null, regions: ['other'], ...over,
})
const catalog: MasteryCatalog = {
  nodes: [],
  updates: [
    { id: '45', name: 'Warframe: Tau', number: '45', released: '2026-12-09' },
    { id: '38', name: 'Warframe: 1999', number: '38', released: '2024-12-13' },
    { id: '33', name: 'Update 33', number: '33', released: '2023-04-26' },
  ],
  items: [
    item('Brysko', { category: 'warframe', mastery_xp: 6000, update: '45', regions: ['tau'] }),
    item('Rauta Prime', { update: '45', regions: ['relics'] }),
    item('AX-52', { update: '38', regions: ['hollvania'] }),
    item('Wyrm', { category: 'sentinel', weapon_class: null, mastery_xp: 6000, buildable: false, regions: ['market', 'futuro'] }),
  ],
}
const cards = () => screen.queryAllByRole('button', { name: /^Detalhes de/ }).map((b) => b.getAttribute('aria-label')!.slice(12))
const summary = () => screen.getByRole('region', { name: 'Resumo' })

beforeEach(() => {
  localStorage.clear()
  progress.reload()
})

describe('Regiões', () => {
  it('mostra o que dá maestria na região e o progresso dela', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/regions')
    fireEvent.click(await screen.findByRole('button', { name: /^Tau \(Fornax\)/ }))
    expect(cards()).toEqual(['Brysko'])
    expect(summary()).toHaveTextContent('Faltam 1 de 1 itens · 6.000 XP de maestria')
    // na região, o cartão diz o update
    expect(screen.getByText('Warframe: Tau')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mestrei Brysko' }))
    expect(cards()).toEqual([])
    expect(summary()).toHaveTextContent('Tudo mestrado aqui')
    expect(screen.getByRole('button', { name: /^Tau \(Fornax\)/ })).toHaveTextContent('1/1')
    // regiões sem item não aparecem; uma que o site não conhece aparece pelo id
    expect(screen.queryByRole('button', { name: /^Duviri/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^futuro/ })).toBeInTheDocument()
  })

  it('shows owned items in blue and explains the bar on hover', async () => {
    progress.setItem('/Lotus/Brysko', 'owned')
    progress.setItem('/Lotus/AX-52', 'mastered')
    mockFetch({ '/api/mastery': catalog })
    renderAt('/regions')
    const all = await screen.findByRole('button', { name: /^Tudo/ })
    expect(all).toHaveTextContent('1/4') // the number is still only what is mastered
    expect([...all.querySelectorAll<HTMLElement>('.bar i')].map((i) => i.style.width)).toEqual(['25%', '25%'])
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    fireEvent.pointerEnter(all)
    const tip = screen.getByRole('tooltip')
    expect(tip).toHaveTextContent('Tem: 2 de 4')
    expect(tip).toHaveTextContent('Mestrado: 1 de 4')
    expect(tip).toHaveTextContent('A barra azul é só o que você tem e ainda não mestrou.')
    fireEvent.pointerLeave(all)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('agrupa por update, do mais novo para o mais antigo', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/regions?by=update') // o endereço antigo leva para /updates
    const nav = await screen.findByRole('navigation', { name: 'Updates' })
    expect(screen.getByRole('heading', { name: 'Maestria por update' })).toBeInTheDocument()
    const names = within(nav).getAllByRole('button').map((b) => b.textContent)
    expect(names).toEqual(['Tudo0/4', 'Warframe: TauU45 · 20260/2', 'Warframe: 1999U38 · 20240/1', 'Update não informado0/1'])
    fireEvent.click(screen.getByRole('button', { name: /^Warframe: Tau/ }))
    expect(cards()).toEqual(['Brysko', 'Rauta Prime'])
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'warframe' } })
    expect(cards()).toEqual(['Brysko'])
  })

  it('abre direto pela URL e detalha um item sem página de atributos', async () => {
    mockFetch({
      '/api/mastery': catalog,
      [`/api/drops?for=${encodeURIComponent('/Lotus/Wyrm')}`]: { name: 'Wyrm', items: [] },
    })
    renderAt('/regions?g=market')
    fireEvent.click(await screen.findByRole('button', { name: 'Detalhes de Wyrm' }))
    const drawer = screen.getByRole('dialog', { name: 'Wyrm' })
    expect(within(drawer).getByText('Mercado')).toBeInTheDocument()
    expect(within(drawer).getByText('Sentinela')).toBeInTheDocument()
    expect(within(drawer).queryByRole('link', { name: 'Ver atributos' })).not.toBeInTheDocument()
    expect(await within(drawer).findByText(/Não aparece na tabela de drops/)).toBeInTheDocument()
  })
})
