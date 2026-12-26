/**
 * Maestria fora dos itens: missões e Junções do mapa (o Steel Path dá o mesmo XP de novo)
 * e os Intrínsecos (1.500 XP por rank).
 */
import type { StarNode } from '../types'
import { tr, type Text } from './i18n'
import type { Progress } from './progress'

export type ChartMode = 'normal' | 'steel'

/** Na ordem do jogo. `Fornax` e `Perita` ficam no sistema Tau. */
const PLANETS: [string, Text][] = [
  ['Earth', ['Terra', 'Earth']],
  ['Venus', ['Vênus', 'Venus']],
  ['Mercury', ['Mercúrio', 'Mercury']],
  ['Mars', ['Marte', 'Mars']],
  ['Phobos', ['Fobos', 'Phobos']],
  ['Deimos', ['Deimos', 'Deimos']],
  ['Ceres', ['Ceres', 'Ceres']],
  ['Jupiter', ['Júpiter', 'Jupiter']],
  ['Europa', ['Europa', 'Europa']],
  ['Saturn', ['Saturno', 'Saturn']],
  ['Uranus', ['Urano', 'Uranus']],
  ['Neptune', ['Netuno', 'Neptune']],
  ['Pluto', ['Plutão', 'Pluto']],
  ['Eris', ['Éris', 'Eris']],
  ['Sedna', ['Sedna', 'Sedna']],
  ['Fornax', ['Fornax (Tau)', 'Fornax (Tau)']],
  ['Perita', ['Perita (Tau)', 'Perita (Tau)']],
]
const PLANET_LABEL = new Map(PLANETS)
export const planetLabel = (id: string) => {
  const label = PLANET_LABEL.get(id)
  return label ? tr(label) : id
}

const zero = (names: string): Text => [`Sem XP de maestria: ${names}.`, `No mastery XP: ${names}.`]

/**
 * Missões que existem no planeta e não dão XP, para ninguém achar que faltam na lista.
 * O serviço só guarda as que dão (`MasteryExp` maior que zero em `Module:Missions/data`, na wiki).
 */
const NO_XP: Record<string, Text> = {
  Earth: zero('Coba, Tikal (Dark Sectors)'),
  Venus: zero('Malva, Romula (Dark Sectors)'),
  Mercury: zero('Apollodorus, Terminus'),
  Mars: zero('Kadesh, Wahiba (Dark Sectors)'),
  Phobos: zero('Memphis, Zeugma (Dark Sectors)'),
  Deimos: ['Sem XP de maestria: todas as missões de Deimos. Só a Junção conta.', 'No mastery XP: every Deimos mission. Only the Junction counts.'],
  Ceres: zero('Gabii, Seimeni (Dark Sectors)'),
  Jupiter: zero('Cameria, Sinai (Dark Sectors)'),
  Europa: zero('Cholistan, Larzac (Dark Sectors)'),
  Saturn: zero('Caracol, Piscinas (Dark Sectors)'),
  Uranus: zero('Assur, Ur (Dark Sectors), Brutus'),
  Neptune: zero('Kelashin, Yursa (Dark Sectors)'),
  Pluto: zero('Hieracon, Sechura (Dark Sectors)'),
  Eris: zero('Akkad, Zabala (Dark Sectors)'),
  Sedna: zero('Amarna, Sangeru (Dark Sectors)'),
  Fornax: ['Sem XP de maestria: as rotas de volta destas missões.', 'No mastery XP: the return routes of these missions.'],
}
export const noXpNotice = (planet: string) => (NO_XP[planet] ? tr(NO_XP[planet]) : null)

/** Tipos com tradução; os outros ficam com o nome em inglês da wiki. */
const MISSION_LABEL: Record<string, Text> = {
  'Solar Rail Junction': ['Junção', 'Junction'],
  Assassination: ['Assassinato', 'Assassination'],
  Capture: ['Captura', 'Capture'],
  Defense: ['Defesa', 'Defense'],
  Excavation: ['Escavação', 'Excavation'],
  Exterminate: ['Extermínio', 'Exterminate'],
  Interception: ['Interceptação', 'Interception'],
  'Mobile Defense': ['Defesa móvel', 'Mobile Defense'],
  Rescue: ['Resgate', 'Rescue'],
  Sabotage: ['Sabotagem', 'Sabotage'],
  Spy: ['Espionagem', 'Spy'],
  Survival: ['Sobrevivência', 'Survival'],
}
export const missionLabel = (type: string) => (MISSION_LABEL[type] ? tr(MISSION_LABEL[type]) : type)

export type Planet = { id: string; nodes: StarNode[] }

export function groupByPlanet(nodes: StarNode[]): Planet[] {
  const by = new Map<string, StarNode[]>()
  for (const n of nodes) by.set(n.planet, [...(by.get(n.planet) ?? []), n])
  // planeta novo que o site ainda não conhece vai para o fim
  const order = [...PLANETS.map(([id]) => id), ...[...by.keys()].filter((id) => !PLANET_LABEL.has(id))]
  return order.filter((id) => by.has(id)).map((id) => ({ id, nodes: by.get(id)! }))
}

export type Tally = { done: number; total: number; xp: number; totalXp: number }

export function tallyNodes(nodes: StarNode[], done: Record<string, true>): Tally {
  const out = { done: 0, total: nodes.length, xp: 0, totalXp: 0 }
  for (const n of nodes) {
    out.totalXp += n.mastery_xp
    if (done[n.id]) {
      out.done++
      out.xp += n.mastery_xp
    }
  }
  return out
}

export const INTRINSIC_MAX = 10
export const INTRINSIC_XP = 1500

export const INTRINSICS: { label: Text; classes: { id: string; label: Text }[] }[] = [
  {
    label: ['Railjack', 'Railjack'],
    classes: [
      { id: 'tactical', label: ['Tático', 'Tactical'] },
      { id: 'piloting', label: ['Pilotagem', 'Piloting'] },
      { id: 'gunnery', label: ['Artilharia', 'Gunnery'] },
      { id: 'engineering', label: ['Engenharia', 'Engineering'] },
      { id: 'command', label: ['Comando', 'Command'] },
    ],
  },
  {
    label: ['Drifter (Duviri)', 'Drifter (Duviri)'],
    classes: [
      { id: 'combat', label: ['Combate', 'Combat'] },
      { id: 'riding', label: ['Montaria', 'Riding'] },
      { id: 'opportunity', label: ['Oportunidade', 'Opportunity'] },
      { id: 'endurance', label: ['Resistência', 'Endurance'] },
    ],
  },
]
const INTRINSIC_IDS = INTRINSICS.flatMap((g) => g.classes.map((c) => c.id))

export function tallyIntrinsics(ranks: Progress['intrinsics']): Tally {
  const total = INTRINSIC_IDS.length * INTRINSIC_MAX
  const done = INTRINSIC_IDS.reduce((n, id) => n + (ranks[id] ?? 0), 0)
  return { done, total, xp: done * INTRINSIC_XP, totalXp: total * INTRINSIC_XP }
}
