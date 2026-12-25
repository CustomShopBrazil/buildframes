/** De onde os itens vêm: os ids são os de `api/data_warframe/src/regions.rs`. */
import { t, tr, type Text } from './i18n'
import type { GameUpdate, MasteryItem } from '../types'

const REGION_SECTIONS: { label: Text; regions: [string, Text][] }[] = [
  {
    label: ['Expansões e mundos abertos', 'Expansions and open worlds'],
    regions: [
      ['tau', ['Tau (Fornax)', 'Tau (Fornax)']],
      ['old_peace', ['The Old Peace', 'The Old Peace']],
      ['hollvania', ['Höllvania (The Hex, 1999)', 'Höllvania (The Hex, 1999)']],
      ['sanctum', ['Sanctum Anatomica (Cavia)', 'Sanctum Anatomica (Cavia)']],
      ['duviri', ['Duviri', 'Duviri']],
      ['zariman', ['Zariman', 'Zariman']],
      ['railjack', ['Railjack', 'Railjack']],
      ['deimos', ['Deimos (Necralisk)', 'Deimos (Necralisk)']],
      ['fortuna', ['Fortuna (Orb Vallis)', 'Fortuna (Orb Vallis)']],
      ['cetus', ['Cetus (Planícies de Eidolon)', 'Cetus (Plains of Eidolon)']],
    ],
  },
  {
    label: ['Planetas', 'Planets'],
    regions: [
      ['mercury', ['Mercúrio', 'Mercury']],
      ['venus', ['Vênus', 'Venus']],
      ['earth', ['Terra', 'Earth']],
      ['lua', ['Lua', 'Lua']],
      ['mars', ['Marte', 'Mars']],
      ['phobos', ['Fobos', 'Phobos']],
      ['ceres', ['Ceres', 'Ceres']],
      ['jupiter', ['Júpiter', 'Jupiter']],
      ['europa', ['Europa', 'Europa']],
      ['saturn', ['Saturno', 'Saturn']],
      ['uranus', ['Urano', 'Uranus']],
      ['neptune', ['Netuno', 'Neptune']],
      ['pluto', ['Plutão', 'Pluto']],
      ['sedna', ['Sedna', 'Sedna']],
      ['eris', ['Éris', 'Eris']],
      ['void', ['Void', 'Void']],
      ['kuva_fortress', ['Fortaleza Kuva', 'Kuva Fortress']],
      ['sanctuary', ['Santuário (Simaris)', 'Sanctuary Onslaught']],
    ],
  },
  {
    label: ['Outras origens', 'Other sources'],
    regions: [
      ['relics', ['Relíquias do Void', 'Void Relics']],
      ['market', ['Mercado', 'Market']],
      ['dojo', ['Dojo do clã', 'Clan Dojo']],
      ['syndicate', ['Sindicatos', 'Syndicates']],
      ['baro', ['Baro Ki’Teer', 'Baro Ki’Teer']],
      ['lich', ['Kuva Lich', 'Kuva Lich']],
      ['sister', ['Irmãs de Parvos', 'Sisters of Parvos']],
      ['simaris', ['Cephalon Simaris', 'Cephalon Simaris']],
      ['nightwave', ['Nightwave', 'Nightwave']],
      ['kahl', ['Guarnição do Kahl', 'Kahl’s Garrison']],
      ['quest', ['Missões de história', 'Quests']],
      ['junction', ['Junções', 'Junctions']],
      ['tribute', ['Tributo diário', 'Daily Tribute']],
      ['event', ['Eventos e invasões', 'Events and invasions']],
      ['enemies', ['Inimigos e chefes', 'Enemies and bosses']],
      ['special', ['Modos especiais', 'Special modes']],
      ['bundled', ['Vem com outro item', 'Comes with another item']],
      ['unavailable', ['Indisponível hoje', 'Currently unavailable']],
      ['other', ['Sem origem catalogada', 'Source not listed']],
    ],
  },
]

const LABELS = new Map(REGION_SECTIONS.flatMap((s) => s.regions))
export const regionLabel = (id: string) => {
  const label = LABELS.get(id)
  return label ? tr(label) : id
}

/** Id do grupo dos itens sem update na wiki. */
export const NO_UPDATE = 'none'

export type Group = { id: string; label: string; hint?: string; items: MasteryItem[] }
export type Section = { label: string | null; groups: Group[] }

function collect(items: MasteryItem[], keys: (i: MasteryItem) => string[]) {
  const by = new Map<string, MasteryItem[]>()
  for (const i of items) for (const k of keys(i)) by.set(k, [...(by.get(k) ?? []), i])
  return by
}

/** Um item pode estar em mais de uma região. */
export function groupByRegion(items: MasteryItem[]): Section[] {
  const by = collect(items, (i) => i.regions)
  const group = (id: string): Group => ({ id, label: regionLabel(id), items: by.get(id) ?? [] })
  const known = REGION_SECTIONS.map((s) => ({ label: tr(s.label), groups: s.regions.map(([id]) => group(id)) }))
  // região nova no serviço que o site ainda não conhece
  known[known.length - 1].groups.push(...[...by.keys()].filter((id) => !LABELS.has(id)).map(group))
  return known
    .map((s) => ({ ...s, groups: s.groups.filter((g) => g.items.length > 0) }))
    .filter((s) => s.groups.length > 0)
}

/** Do update mais novo para o mais antigo (a ordem do serviço). */
export function groupByUpdate(items: MasteryItem[], updates: GameUpdate[]): Section[] {
  const by = collect(items, (i) => [i.update ?? NO_UPDATE])
  const groups: Group[] = updates.map((u) => ({
    id: u.id,
    label: u.name,
    hint: `U${u.number} · ${u.released.slice(0, 4)}`,
    items: by.get(u.id) ?? [],
  }))
  groups.push({ id: NO_UPDATE, label: t('Update não informado', 'Update not listed'), items: by.get(NO_UPDATE) ?? [] })
  return [{ label: null, groups: groups.filter((g) => g.items.length > 0) }]
}
