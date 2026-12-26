import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { groupDrops } from '../components/Drops'
import { STORAGE_KEY, progress } from '../lib/progress'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'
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

describe('Arsenal', () => {
  it('marca tenho/mestrado, soma o XP e salva no navegador', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/arsenal')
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
    renderAt('/arsenal')
    const summary = await screen.findByRole('region', { name: 'Resumo' })
    expect(within(summary).getByText('9.198')).toBeInTheDocument() // 6000 + 24 + 174 + 3000
    expect(screen.getByRole('link', { name: /^Mapa normal/ })).toHaveTextContent('1/2')
    expect(screen.getByRole('link', { name: /^Steel Path/ })).toHaveTextContent('2/2')
    expect(screen.getByRole('link', { name: /^Intrínsecos/ })).toHaveTextContent('2/90')
  })

  it('filtra por categoria, busca, ordena e marca itens acima do MR', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/arsenal')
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
    renderAt('/arsenal')
    fireEvent.click(await screen.findByRole('button', { name: 'Detalhes de Volt Prime' }))
    const drawer = await screen.findByRole('dialog', { name: 'Volt Prime' })
    expect(await within(drawer).findByText('Neuroptics Blueprint')).toBeInTheDocument()
    // only the best source of each part, until the arrow opens the others
    const relicNames = () => within(drawer).getAllByRole('button', { name: /Relic$/ }).map((b) => b.textContent)
    expect(relicNames()).toEqual(['Meso V2 Relic', 'Neo N9 Relic'])
    fireEvent.click(within(drawer).getByRole('button', { name: 'Mais 1 fontes: Neuroptics Blueprint' }))
    // refinamentos em ordem; a relíquia que dá para farmar vem antes da fora de circulação
    expect(within(drawer).getByText(/Intacta 11% · Radiante 20%/)).toBeInTheDocument()
    expect(relicNames()).toEqual(['Meso V2 Relic', 'Neo N9 Relic', 'Axi V1 Relic'])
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
    renderAt('/arsenal')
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
    renderAt('/arsenal')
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
    renderAt('/arsenal')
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
    expect(await dialog.findByText('Progresso recuperado: 1 itens e 0 missões.')).toBeInTheDocument()
    pick('oi')
    expect(await dialog.findByText(/Arquivo inválido/)).toBeInTheDocument()
    expect(progress.get().items[VOLT_PRIME]).toBe('mastered') // o arquivo ruim não mexe em nada
    restore()
  })

  it('o foco fica no modal e Esc fecha', async () => {
    mockFetch({ '/api/mastery': catalog })
    renderAt('/regions')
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

describe('Vaulted items', () => {
  it('are flagged on the card and in the side panel', async () => {
    mockFetch({ '/api/mastery': { ...catalog, items: [items[0], { ...items[1], vaulted: true }] }, [`/api/drops?for=${enc(VOLT_PRIME)}`]: voltPrimeDrops })
    renderAt('/arsenal')
    await screen.findByRole('button', { name: 'Detalhes de Volt Prime' })
    expect(within(card('Volt Prime')).getByText('No vault')).toBeInTheDocument()
    expect(within(card('Volt')).queryByText('No vault')).not.toBeInTheDocument()
    fireEvent.click(card('Volt Prime'))
    expect(within(screen.getByRole('dialog', { name: 'Volt Prime' })).getByText('No vault')).toBeInTheDocument()
  })
})

describe('Parts of an item', () => {
  const part = (id: string, name: string | null, name_en: string | null, count = 1) => ({ id, name, name_en, count })
  const withParts = (parts: MasteryItem['parts']) => ({ ...catalog, items: [{ ...items[1], parts }] })
  const open = async (parts: MasteryItem['parts']) => {
    mockFetch({ '/api/mastery': withParts(parts), [`/api/drops?for=${enc(VOLT_PRIME)}`]: voltPrimeDrops })
    renderAt('/arsenal')
    fireEvent.click(await screen.findByRole('button', { name: 'Detalhes de Volt Prime' }))
    return within(screen.getByRole('dialog', { name: 'Volt Prime' }))
  }

  it('checking them all marks the item as owned, and the other way around', async () => {
    const drawer = await open([part('/B', null, null), part('/C', 'Volt Prime: Chassi', 'Volt Prime Chassis'), part('/P', 'Bronco', 'Bronco', 2)])
    const list = within(drawer.getByRole('region', { name: 'Partes' }))
    const owned = drawer.getByRole('button', { name: 'Tenho Volt Prime' })
    expect(list.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Diagrama', 'Chassi', 'Bronco×2'])

    for (const box of list.getAllByRole('checkbox')) {
      expect(owned).toHaveAttribute('aria-pressed', 'false')
      fireEvent.click(box)
    }
    expect(owned).toHaveAttribute('aria-pressed', 'true')
    expect(list.getByText('3/3')).toBeInTheDocument()

    fireEvent.click(list.getByRole('checkbox', { name: /Chassi/ }))
    expect(owned).toHaveAttribute('aria-pressed', 'false')
    expect(list.getByText('2/3')).toBeInTheDocument()

    expect(drawer.getByRole('button', { name: 'Farmando Volt Prime: 2 de 3 partes' })).toBe(owned)
  })

  it('Owned asks for the parts: some of them is Farming, all of them is Owned', async () => {
    mockFetch({ '/api/mastery': withParts([part('/B', null, null), part('/C', 'Volt Prime: Chassi', 'Volt Prime Chassis')]) })
    renderAt('/arsenal')
    fireEvent.click(await screen.findByRole('button', { name: 'Tenho Volt Prime' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Partes de Volt Prime' }))
    expect(progress.get().items).toEqual({})

    fireEvent.click(dialog.getByRole('checkbox', { name: 'Chassi' }))
    expect(dialog.getByRole('status')).toHaveTextContent('Faltam 1 de 2: o item fica como Farmando.')
    fireEvent.click(dialog.getByRole('button', { name: 'Pronto' }))
    // the click inside the dialog must not open the card behind it
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(progress.get().items).toEqual({})
    expect(within(card('Volt Prime')).getByText('Farmando 1/2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Farmando Volt Prime: 1 de 2 partes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tenho todas' }))
    expect(progress.get().items).toEqual({ [VOLT_PRIME]: 'owned' })
    expect(screen.queryByText('Farmando 1/2')).not.toBeInTheDocument()

    // already owned: one click still unmarks it
    fireEvent.click(screen.getByRole('button', { name: 'Tenho Volt Prime' }))
    expect(progress.get().items).toEqual({})
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('an item without parts is marked right away', async () => {
    mockFetch({ '/api/mastery': withParts([]) })
    renderAt('/arsenal')
    fireEvent.click(await screen.findByRole('button', { name: 'Tenho Volt Prime' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(progress.get().items).toEqual({ [VOLT_PRIME]: 'owned' })
  })

  it('tells when the item has no parts', async () => {
    const drawer = await open([])
    expect(drawer.getByText('Este item não tem partes separadas.')).toBeInTheDocument()
  })

  it('shows nothing before the recipes are synced', async () => {
    const drawer = await open(null)
    expect(drawer.queryByRole('region', { name: 'Partes' })).not.toBeInTheDocument()
  })
})
