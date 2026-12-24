import { useMemo, useState } from 'react'
import { api } from '../api'
import { formatStat } from '../lib/stats'
import type { Drop, WikiAcquisition } from '../types'
import { AsyncView, useAsync } from './ui'
import { WikiLink } from './WikiLink'

/** Tipo de fonte, pela seção da tabela oficial. */
export const SECTION_LABEL: Record<string, string> = {
  missionRewards: 'Missão',
  relicRewards: 'Relíquia',
  keyRewards: 'Chave',
  transientRewards: 'Recompensa dinâmica',
  sortieRewards: 'Sortie',
  cetusRewards: 'Bounty de Cetus',
  solarisRewards: 'Bounty de Orb Vallis',
  deimosRewards: 'Bounty do Cambion Drift',
  zarimanRewards: 'Bounty do Zariman',
  entratiLabRewards: 'Bounty dos Laboratórios',
  hexRewards: 'Bounty do Hex',
  tauRewards: 'Bounty de Tau Fornax',
  modByAvatar: 'Inimigo',
  blueprintByAvatar: 'Inimigo',
  resourceByAvatar: 'Inimigo',
  sigilByAvatar: 'Inimigo',
  additionalItemByAvatar: 'Inimigo',
  relicByAvatar: 'Inimigo',
}

const REFINEMENT: Record<string, string> = {
  Intact: 'Intacta',
  Exceptional: 'Excepcional',
  Flawless: 'Impecável',
  Radiant: 'Radiante',
}

/** Chance final: a do item × a de a fonte dar drop (inimigos). */
export const effectiveChance = (d: Drop) => (d.chance * (d.source_chance ?? 100)) / 100

const pct = (n: number) => `${formatStat(n, 'dec')}%`

/** `Volt Prime Neuroptics Blueprint` → `Neuroptics Blueprint`. */
function partLabel(item: string, base: string) {
  if (item.toLowerCase() === base.toLowerCase()) return 'Item inteiro'
  const rest = item.slice(base.length).trim()
  return rest || item
}

type Relic = {
  name: string
  /** `false` = fora de circulação (não cai em missão). `null` = sem a informação. */
  available: boolean | null
  chances: { refinement: string; chance: number }[]
}

const REFINEMENT_ORDER = ['Intact', 'Exceptional', 'Flawless', 'Radiant']
type Part = { item: string; relics: Relic[]; others: Drop[] }

export function groupDrops(drops: Drop[]): Part[] {
  const parts = new Map<string, Part>()
  for (const d of drops) {
    let part = parts.get(d.item)
    if (!part) {
      part = { item: d.item, relics: [], others: [] }
      parts.set(d.item, part)
    }
    if (d.section === 'relicRewards') {
      let relic = part.relics.find((r) => r.name === d.source)
      if (!relic) {
        relic = { name: d.source, available: d.relic_available ?? null, chances: [] }
        part.relics.push(relic)
      }
      relic.chances.push({ refinement: d.detail ?? '', chance: d.chance })
    } else {
      part.others.push(d)
    }
  }
  for (const part of parts.values()) {
    for (const r of part.relics) {
      r.chances.sort((a, b) => REFINEMENT_ORDER.indexOf(a.refinement) - REFINEMENT_ORDER.indexOf(b.refinement))
    }
    // primeiro as que dá para farmar hoje, depois pela melhor chance
    const best = (r: Relic) => Math.max(...r.chances.map((c) => c.chance))
    part.relics.sort((a, b) => Number(b.available !== false) - Number(a.available !== false) || best(b) - best(a))
  }
  return [...parts.values()].sort((a, b) => a.item.localeCompare(b.item))
}

const SHOWN = 8

/** Onde conseguir um item ou mod, pela tabela de drops oficial da DE. */
export function DropsPanel({ uniqueName, kind }: { uniqueName: string; kind: 'item' | 'mod' }) {
  const state = useAsync(() => api.drops(uniqueName), [uniqueName])
  return (
    <section className="drops" aria-label="Onde conseguir">
      <AsyncView state={state}>
        {(res) =>
          res.items.length === 0 && res.wiki ? (
            <WikiAcquisitionView wiki={res.wiki} />
          ) : res.items.length === 0 ? (
            <p className="muted">
              {kind === 'mod'
                ? 'Este mod não aparece na tabela de drops da DE. Normalmente vem de sindicatos, Nightwave, eventos, Baro Ki’Teer ou missões de história.'
                : 'Não aparece na tabela de drops da DE. Normalmente vem do Mercado, da pesquisa do Dojo, de vendedores (sindicatos, Simaris, Baro Ki’Teer), de missões de história ou de Liches/Irmãs.'}
            </p>
          ) : (
            groupDrops(res.items).map((p) => <PartDrops key={p.item} part={p} base={res.name} />)
          )
        }
      </AsyncView>
    </section>
  )
}

/** Texto da seção "Acquisition" da wiki, com o crédito que a licença pede. */
function WikiAcquisitionView({ wiki }: { wiki: WikiAcquisition }) {
  return (
    <div className="wiki-acquisition">
      <p className="muted">Não aparece na tabela de drops da DE. Segundo a wiki oficial (em inglês):</p>
      <blockquote lang="en" cite={wiki.url}>
        {wiki.paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </blockquote>
      <p className="credit">
        Fonte:{' '}
        <a href={wiki.url} target="_blank" rel="noopener noreferrer">
          {wiki.source}, “{wiki.title}”
        </a>{' '}
        · licença{' '}
        <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" target="_blank" rel="noopener noreferrer license">
          {wiki.license}
        </a>
      </p>
    </div>
  )
}

function PartDrops({ part, base }: { part: Part; base: string }) {
  const [all, setAll] = useState(false)
  const others = useMemo(() => [...part.others].sort((a, b) => effectiveChance(b) - effectiveChance(a)), [part.others])
  const label = partLabel(part.item, base)
  return (
    <div className="drop-part">
      {label !== 'Item inteiro' && <h4>{label}</h4>}
      {part.relics.length > 0 && (
        <ul className="drop-list">
          {part.relics.map((r) => (
            <RelicRow key={r.name} relic={r} />
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul className="drop-list">
          {(all ? others : others.slice(0, SHOWN)).map((d, i) => (
            <li key={i}>
              <span className="tag">{SECTION_LABEL[d.section] ?? d.section}</span>
              <span className="where">
                {d.source}
                {d.detail && <small> · {d.detail}</small>}
              </span>
              <span className="chance" title={d.source_chance != null ? `${pct(d.source_chance)} de drop × ${pct(d.chance)}` : d.rarity ?? ''}>
                {pct(effectiveChance(d))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {others.length > SHOWN && (
        <button className="link" onClick={() => setAll(!all)}>
          {all ? 'Mostrar menos' : `Ver todas as ${others.length} fontes`}
        </button>
      )}
    </div>
  )
}

function RelicRow({ relic }: { relic: Relic }) {
  const [open, setOpen] = useState(false)
  return (
    <li className={`relic${relic.available === false ? ' vaulted' : ''}`}>
      <span className="tag">{relic.available === false ? 'Fora de circulação' : 'Relíquia'}</span>
      <span className="where">
        <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {relic.name}
        </button>
        <small>
          {' '}
          · {relic.chances.map((c) => `${REFINEMENT[c.refinement] ?? c.refinement} ${pct(c.chance)}`).join(' · ')}
        </small>
      </span>
      <WikiLink name={relic.name} />
      {open && <RelicSources name={relic.name} />}
    </li>
  )
}

/** Onde a relíquia cai (missões). Sem nenhuma: está fora de circulação. */
function RelicSources({ name }: { name: string }) {
  const state = useAsync(() => api.dropsByName(name), [name])
  return (
    <div className="relic-sources">
      <AsyncView state={state}>
        {(res) =>
          res.items.length === 0 ? (
            <p className="muted">
              Relíquia fora de circulação (vaulted): não cai em nenhuma missão hoje. Dá para conseguir por troca com
              outros jogadores ou quando a DE trouxer de volta.
            </p>
          ) : (
            <ul className="drop-list">
              {[...res.items]
                .sort((a, b) => effectiveChance(b) - effectiveChance(a))
                .slice(0, 6)
                .map((d, i) => (
                  <li key={i}>
                    <span className="tag">{SECTION_LABEL[d.section] ?? d.section}</span>
                    <span className="where">
                      {d.source}
                      {d.detail && <small> · {d.detail}</small>}
                    </span>
                    <span className="chance">{pct(effectiveChance(d))}</span>
                  </li>
                ))}
            </ul>
          )
        }
      </AsyncView>
    </div>
  )
}
