import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { groupDrops } from '../components/Drops'
import { STORAGE_KEY, progress } from '../lib/progress'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'
import { mod } from '../test/data'
import type { Drop, MasteryCatalog, MasteryItem } from '../types'

const VOLT_PRIME = '/Lotus/Powersuits/Volt/VoltPrime'
const extra = { buildable: true, update: null, regions: [] }
const items: MasteryItem[] = [
  { unique_name: '/Lotus/Powersuits/Volt/Volt', name: 'Volt', name_en: 'Volt', category: 'warframe', image: null, mastery_req: 0, weapon_class: null, max_rank: 30, mastery_xp: 6000, ...extra },
  { unique_name: VOLT_PRIME, name: 'Volt Prime', name_en: 'Volt Prime', category: 'warframe', image: null, mastery_req: 0, weapon_class: null, max_rank: 30, mastery_xp: 6000, ...extra },
  { unique_name: '/Lotus/Weapons/Tenno/Rifle/Rifle', name: 'Braton', name_en: 'Braton', category: 'primary', image: null, mastery_req: 0, weapon_class: 'rifle', max_rank: 30, mastery_xp: 3000, ...extra },
  { unique_name: '/Lotus/Weapons/Grineer/KuvaLich/Kuva', name: 'Kuva Bramma', name_en: 'Kuva Bramma', category: 'primary', image: null, mastery_req: 13, weapon_class: 'bow', max_rank: 40, mastery_xp: 4000, ...extra },
]
const node = (id: string, planet: string, mastery_xp: number) => ({ id, name: id, planet, mission_type: 'Capture', mastery_xp, min_level: 1, max_level: 3 })
const catalog: MasteryCatalog = { updates: [], items, nodes: [node('Mantle', 'Earth', 24), node('Olivine', 'Perita', 150)] }
const d = (over: Partial<Drop>): Drop => ({
  section: 'missionRewards', source: 'X', detail: null, item: 'Volt Prime Blueprint', rarity: 'Rare', chance: 10, source_chance: null, ...over,
})
const voltPrimeDrops = {
  name: 'Volt Prime',
  items: [
    d({ section: 'relicRewards', source: 'Axi V1 Relic', detail: 'Radiant', item: 'Volt Prime Neuroptics Blueprint', chance: 20, relic_available: false }),
    d({ section: 'relicRewards', source: 'Axi V1 Relic', detail: 'Intact', item: 'Volt Prime Neuroptics Blueprint', chance: 11, relic_available: false }),
    d({ section: 'relicRewards', source: 'Neo N9 Relic', detail: 'Intact', item: 'Volt Prime Neuroptics Blueprint', chance: 2, relic_available: true }),
    d({ section: 'relicRewards', source: 'Meso V2 Relic', detail: 'Intact', item: 'Volt Prime Blueprint', chance: 2, relic_available: true }),
  ],
}
const enc = encodeURIComponent
/** O jsdom não baixa arquivos: conta os downloads pedidos. */
function mockDownload() {
  const created = vi.fn(() => 'blob:x')
  URL.createObjectURL = created
  URL.revokeObjectURL = vi.fn()
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  return { created, restore: () => click.mockRestore() }
}
const card = (name: string) => screen.getByRole('button', { name: `Detalhes de ${name}` })

beforeEach(() => {
  localStorage.clear()
  progress.reload()
})

describe('Maestria', () => {
  it('marca tenho/mestrado, soma o XP e salva no navegador', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/')
    const summary = await screen.findByRole('region', { name: 'Resumo' })
    expect(within(summary).getByText('/4')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mestrei Volt' }))
    // mestrado sai do filtro padrão "Falta mestrar"
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Detalhes de Volt' })).not.toBeInTheDocument())
    expect(within(summary).getByText('6.000')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).items).toEqual({ '/Lotus/Powersuits/Volt/Volt': 'mastered' })

    fireEvent.click(screen.getByRole('button', { name: 'Tenho Braton' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tenho, falta mestrar' }))
    expect(card('Braton')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Detalhes de Volt Prime' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mestrados' }))
    expect(card('Volt')).toBeInTheDocument()
    // desmarcar "Mestrado" volta para "Tenho"
    fireEvent.click(screen.getByRole('button', { name: 'Mestrei Volt' }))
    expect(progress.get().items['/Lotus/Powersuits/Volt/Volt']).toBe('owned')
  })

  it('soma itens, mapa, Steel Path e Intrínsecos no XP total', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1, mr: null, items: { [VOLT_PRIME]: 'mastered' }, mods: {},
        nodes: { Mantle: true }, steel: { Mantle: true, Olivine: true }, intrinsics: { tactical: 2 },
      }),
    )
    progress.reload()
    mockFetch({ '/api/mastery': catalog })
    renderAt('/')
    const summary = await screen.findByRole('region', { name: 'Resumo' })
    expect(within(summary).getByText('9.198')).toBeInTheDocument() // 6000 + 24 + 174 + 3000
    expect(screen.getByRole('link', { name: /^Mapa normal/ })).toHaveTextContent('1/2')
    expect(screen.getByRole('link', { name: /^Steel Path/ })).toHaveTextContent('2/2')
    expect(screen.getByRole('link', { name: /^Intrínsecos/ })).toHaveTextContent('2/90')
  })

  it('filtra por categoria, busca, ordena e marca itens acima do MR', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/')
    await screen.findByRole('region', { name: 'Resumo' })
    fireEvent.click(screen.getByRole('button', { name: /^Primárias/ }))
    expect(screen.queryByRole('button', { name: 'Detalhes de Volt' })).not.toBeInTheDocument()
    expect(within(card('Kuva Bramma')).getByText('Primária · 4.000 XP')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Meu MR no jogo'), { target: { value: '8' } })
    expect(within(card('Kuva Bramma')).getByText('MR 13')).toBeInTheDocument()
    expect(progress.get().mr).toBe(8)

    fireEvent.change(screen.getByLabelText('Ordenar'), { target: { value: 'xp' } })
    const names = screen.getAllByRole('button', { name: /^Detalhes de/ }).map((b) => b.getAttribute('aria-label'))
    expect(names).toEqual(['Detalhes de Kuva Bramma', 'Detalhes de Braton'])

    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'bram' } })
    expect(screen.getAllByRole('button', { name: /^Detalhes de/ })).toHaveLength(1)
  })

  it('mostra onde cada parte cai e se a relíquia está fora de circulação', async () => {
    mockFetch({
      '/api/mastery': catalog,
      [`/api/drops?for=${enc(VOLT_PRIME)}`]: voltPrimeDrops,
      [`/api/drops?name=${enc('Axi V1 Relic')}`]: { name: 'Axi V1 Relic', items: [] },
      [`/api/drops?name=${enc('Meso V2 Relic')}`]: {
        name: 'Meso V2 Relic',
        items: [d({ source: 'Earth/Mantle (Capture)', detail: 'Rotation A', item: 'Meso V2 Relic', chance: 12.5 })],
      },
    })
    renderAt('/')
    fireEvent.click(await screen.findByRole('button', { name: 'Detalhes de Volt Prime' }))
    const drawer = await screen.findByRole('dialog', { name: 'Volt Prime' })
    expect(await within(drawer).findByText('Neuroptics Blueprint')).toBeInTheDocument()
    // refinamentos em ordem; a relíquia que dá para farmar vem antes da fora de circulação
    expect(within(drawer).getByText(/Intacta 11% · Radiante 20%/)).toBeInTheDocument()
    const relics = within(drawer).getAllByRole('button', { name: /Relic$/ }).map((b) => b.textContent)
    expect(relics).toEqual(['Meso V2 Relic', 'Neo N9 Relic', 'Axi V1 Relic'])
    expect(within(drawer).getByText('Fora de circulação')).toBeInTheDocument()

    fireEvent.click(within(drawer).getByRole('button', { name: 'Axi V1 Relic' }))
    expect(await within(drawer).findByText(/fora de circulação/)).toBeInTheDocument()
    fireEvent.click(within(drawer).getByRole('button', { name: 'Meso V2 Relic' }))
    expect(await within(drawer).findByText('Earth/Mantle (Capture)')).toBeInTheDocument()

    expect(within(drawer).getByRole('link', { name: 'Volt Prime na wiki oficial' })).toHaveAttribute(
      'href',
      'https://wiki.warframe.com/w/Volt_Prime',
    )
    // marcar pelo painel também vale
    fireEvent.click(within(drawer).getByRole('button', { name: 'Tenho Volt Prime' }))
    expect(progress.get().items[VOLT_PRIME]).toBe('owned')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('item sem drop explica de onde costuma vir', async () => {
    mockFetch({
      '/api/mastery': catalog,
      [`/api/drops?for=${enc('/Lotus/Weapons/Tenno/Rifle/Rifle')}`]: { name: 'Braton', items: [] },
    })
    renderAt('/')
    fireEvent.click(await screen.findByRole('button', { name: 'Detalhes de Braton' }))
    expect(await screen.findByText(/Mercado, da pesquisa do Dojo/)).toBeInTheDocument()
  })

  it('arma sem drop mostra o que a wiki oficial diz, com o crédito', async () => {
    mockFetch({
      '/api/mastery': catalog,
      [`/api/drops?for=${enc('/Lotus/Weapons/Tenno/Rifle/Rifle')}`]: {
        name: 'Braton',
        items: [],
        wiki: {
          title: 'Braton',
          url: 'https://wiki.warframe.com/w/Braton',
          paragraphs: ['A fully built Braton can be purchased from the Market for 25,000 Credits.'],
          license: 'CC BY-NC-SA 3.0',
          source: 'WARFRAME Wiki',
        },
      },
    })
    renderAt('/')
    fireEvent.click(await screen.findByRole('button', { name: 'Detalhes de Braton' }))
    const drawer = await screen.findByRole('dialog', { name: 'Braton' })
    expect(await within(drawer).findByText(/purchased from the Market for 25,000 Credits/)).toBeInTheDocument()
    expect(within(drawer).queryByText(/Mercado, da pesquisa do Dojo/)).not.toBeInTheDocument()
    expect(within(drawer).getByRole('link', { name: 'WARFRAME Wiki, “Braton”' })).toHaveAttribute(
      'href',
      'https://wiki.warframe.com/w/Braton',
    )
    expect(within(drawer).getByRole('link', { name: 'CC BY-NC-SA 3.0' })).toBeInTheDocument()
  })

  it('o painel baixa uma cópia e apaga o progresso', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, mr: null, items: { [VOLT_PRIME]: 'mastered' }, mods: {} }))
    progress.reload()
    mockFetch({ '/api/mastery': catalog })
    const { created, restore } = mockDownload()
    renderAt('/')
    const panel = within(await screen.findByRole('region', { name: 'Seu progresso' }))
    fireEvent.click(panel.getByRole('button', { name: 'Baixar cópia' }))
    expect(created).toHaveBeenCalledOnce()

    fireEvent.click(panel.getByRole('button', { name: 'Apagar' }))
    expect(progress.get().items).not.toEqual({})
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Apagar tudo' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(progress.get().items).toEqual({})
    restore()
  })
})

describe('Coleção de mods', () => {
  const serration = mod({ unique_name: '/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod', name: 'Serração', name_en: 'Serration', type: 'PRIMARY' })
  const vitality = mod({ unique_name: '/Lotus/Upgrades/Mods/Warframe/AvatarHealthMaxMod', name: 'Vitalidade', type: 'WARFRAME' })
  const companion = mod({ unique_name: '/Lotus/Upgrades/Mods/Sentinel/X', name: 'Fetch', type: 'SENTINEL' })

  it('marca os mods que tenho e mostra onde o que falta cai', async () => {
    mockFetch({
      '/api/mods': [serration, vitality, companion],
      [`/api/drops?for=${enc(serration.unique_name)}`]: {
        name: 'Serration',
        items: [
          d({ section: 'modByAvatar', source: 'Tusk Thumper', item: 'Serration', chance: 12.5, source_chance: 15 }),
          d({ source: 'Earth/Mantle (Capture)', item: 'Serration', chance: 7.69 }),
        ],
      },
    })
    renderAt('/mods')
    expect(await screen.findByText('Vitalidade')).toBeInTheDocument()
    expect(screen.queryByText('Serração')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tenho Vitalidade' }))
    expect(progress.get().mods[vitality.unique_name]).toBe(true)
    // "Não tenho" é o padrão: o mod marcado sai da lista
    await waitFor(() => expect(screen.queryByText('Vitalidade')).not.toBeInTheDocument())
    expect(screen.getByText('Você tem todos daqui. 🎉')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Companheiros' }))
    expect(screen.getByText('Fetch')).toBeInTheDocument()

    // a busca também aceita o nome em inglês
    fireEvent.change(screen.getByLabelText('Buscar mod'), { target: { value: 'serration' } })
    fireEvent.click(screen.getByText('Serração'))
    const drawer = await screen.findByRole('dialog', { name: 'Serração' })
    const rows = await within(drawer).findAllByRole('listitem')
    // ordenado pela chance final: missão 7,69% > inimigo 15% × 12,5% = 1,88%
    expect(rows[0]).toHaveTextContent('Earth/Mantle (Capture)7,69%')
    expect(rows[1]).toHaveTextContent('Tusk Thumper1,88%')
    expect(within(drawer).getByRole('link', { name: 'Serration na wiki oficial' })).toHaveAttribute(
      'href',
      'https://wiki.warframe.com/w/Serration',
    )
    fireEvent.click(within(drawer).getByRole('button', { name: 'Tenho Serração' }))
    expect(progress.get().mods[serration.unique_name]).toBe(true)
  })
})

describe('groupDrops', () => {
  it('agrupa por parte e junta os refinamentos da relíquia', () => {
    const parts = groupDrops(voltPrimeDrops.items)
    expect(parts.map((p) => p.item)).toEqual(['Volt Prime Blueprint', 'Volt Prime Neuroptics Blueprint'])
    expect(parts[1].relics).toEqual([
      { name: 'Neo N9 Relic', available: true, chances: [{ refinement: 'Intact', chance: 2 }] },
      {
        name: 'Axi V1 Relic',
        available: false,
        chances: [
          { refinement: 'Intact', chance: 11 },
          { refinement: 'Radiant', chance: 20 },
        ],
      },
    ])
  })
})

describe('Salvar progresso', () => {
  const openDialog = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Salvar progresso' }))
    return within(screen.getByRole('dialog', { name: 'Salvar seu progresso' }))
  }

  it('explica, baixa e importa pelo modal do topo', async () => {
    mockFetch({ '/api/mastery': catalog })
    const { created, restore } = mockDownload()
    renderAt('/planets')
    const dialog = openDialog()
    expect(dialog.getByText(/só neste navegador/)).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: 'Baixar' })).toHaveFocus()
    fireEvent.click(dialog.getByRole('button', { name: 'Baixar' }))
    expect(created).toHaveBeenCalledOnce()
    expect(dialog.getByRole('status')).toHaveTextContent('Cópia baixada')

    const pick = (content: string) =>
      fireEvent.change(dialog.getByLabelText('Arquivo de progresso'), { target: { files: [new File([content], 'p.json')] } })
    pick(JSON.stringify({ version: 1, mr: 3, items: { [VOLT_PRIME]: 'mastered' }, mods: {} }))
    expect(await dialog.findByText('Progresso recuperado: 1 itens e 0 mods.')).toBeInTheDocument()
    pick('oi')
    expect(await dialog.findByText(/Arquivo inválido/)).toBeInTheDocument()
    expect(progress.get().items[VOLT_PRIME]).toBe('mastered') // o arquivo ruim não mexe em nada
    restore()
  })

  it('o foco fica no modal e Esc fecha', async () => {
    mockFetch({ '/api/mods': [] })
    renderAt('/mods')
    screen.getByRole('button', { name: 'Salvar progresso' }).focus()
    const dialog = openDialog()
    const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey })
    tab(true)
    expect(dialog.getByRole('button', { name: 'Fechar' })).toHaveFocus()
    tab()
    expect(dialog.getByRole('button', { name: 'Baixar' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Salvar progresso' })).toHaveFocus()
  })
})
