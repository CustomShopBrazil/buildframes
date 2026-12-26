import { useMemo, useState } from 'react'
import { api } from '../api'
import { t, tr, type Text } from '../lib/i18n'
import { formatStat } from '../lib/stats'
import type { Drop, WikiAcquisition } from '../types'
import { AsyncView, useAsync } from './ui'
import { WikiLink } from './WikiLink'

/** Tipo de fonte, pela seção da tabela oficial. */
const SECTION_LABEL: Record<string, Text> = {
  missionRewards: ['Missão', 'Mission'],
  relicRewards: ['Relíquia', 'Relic'],
  keyRewards: ['Chave', 'Key'],
  transientRewards: ['Recompensa dinâmica', 'Dynamic reward'],
  sortieRewards: ['Sortie', 'Sortie'],
  cetusRewards: ['Bounty de Cetus', 'Cetus bounty'],
  solarisRewards: ['Bounty de Orb Vallis', 'Orb Vallis bounty'],
  deimosRewards: ['Bounty do Cambion Drift', 'Cambion Drift bounty'],
  zarimanRewards: ['Bounty do Zariman', 'Zariman bounty'],
  entratiLabRewards: ['Bounty dos Laboratórios', 'Entrati Labs bounty'],
  hexRewards: ['Bounty do Hex', 'Hex bounty'],
  tauRewards: ['Bounty de Tau Fornax', 'Tau Fornax bounty'],
  modByAvatar: ['Inimigo', 'Enemy'],
  blueprintByAvatar: ['Inimigo', 'Enemy'],
  resourceByAvatar: ['Inimigo', 'Enemy'],
  sigilByAvatar: ['Inimigo', 'Enemy'],
  additionalItemByAvatar: ['Inimigo', 'Enemy'],
  relicByAvatar: ['Inimigo', 'Enemy'],
}

const REFINEMENT: Record<string, Text> = {
  Intact: ['Intacta', 'Intact'],
  Exceptional: ['Excepcional', 'Exceptional'],
  Flawless: ['Impecável', 'Flawless'],
  Radiant: ['Radiante', 'Radiant'],
}

const sectionLabel = (s: string) => (SECTION_LABEL[s] ? tr(SECTION_LABEL[s]) : s)
const refinementLabel = (r: string) => (REFINEMENT[r] ? tr(REFINEMENT[r]) : r)

/** Chance final: a do item × a de a fonte dar drop (inimigos). */
export const effectiveChance = (d: Drop) => (d.chance * (d.source_chance ?? 100)) / 100

const pct = (n: number) => `${formatStat(n, 'dec')}%`

/** `Volt Prime Neuroptics Blueprint` → `Neuroptics Blueprint`. `null` = o item inteiro. */
function partLabel(item: string, base: string) {
  if (item.toLowerCase() === base.toLowerCase()) return null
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

/** Onde conseguir um item ou mod, pela tabela de drops oficial da DE. */
export function DropsPanel({ uniqueName, kind }: { uniqueName: string; kind: 'item' | 'mod' }) {
  const state = useAsync(() => api.drops(uniqueName), [uniqueName])
  return (
    <section className="drops" aria-label={t('Onde conseguir', 'Where to get it')}>
      <AsyncView state={state}>
        {(res) =>
          res.items.length === 0 && res.wiki ? (
            <WikiAcquisitionView wiki={res.wiki} />
          ) : res.items.length === 0 ? (
            <p className="muted">
              {kind === 'mod'
                ? t('Este mod não aparece na tabela de drops da DE. Normalmente vem de sindicatos, Nightwave, eventos, Baro Ki’Teer ou missões de história.', 'This mod is not in DE’s drop table. It usually comes from syndicates, Nightwave, events, Baro Ki’Teer or story quests.')
                : t('Não aparece na tabela de drops da DE. Normalmente vem do Mercado, da pesquisa do Dojo, de vendedores (sindicatos, Simaris, Baro Ki’Teer), de missões de história ou de Liches/Irmãs.', 'Not in DE’s drop table. It usually comes from the Market, Dojo research, vendors (syndicates, Simaris, Baro Ki’Teer), story quests or Liches/Sisters.')}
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
      <p className="muted">{t('Não aparece na tabela de drops da DE. Segundo a wiki oficial (em inglês):', 'Not in DE’s drop table. According to the official wiki:')}</p>
      <blockquote lang="en" cite={wiki.url}>
        {wiki.paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </blockquote>
      <p className="credit">
        {t('Fonte:', 'Source:')}{' '}
        <a href={wiki.url} target="_blank" rel="noopener noreferrer">
          {wiki.source}, “{wiki.title}”
        </a>{' '}
        · {t('licença', 'license')}{' '}
        <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" target="_blank" rel="noopener noreferrer license">
          {wiki.license}
        </a>
      </p>
    </div>
  )
}

/** Shows the best source; the arrow opens the others. */
function PartDrops({ part, base }: { part: Part; base: string }) {
  const [open, setOpen] = useState(false)
  const others = useMemo(() => [...part.others].sort((a, b) => effectiveChance(b) - effectiveChance(a)), [part.others])
  const label = partLabel(part.item, base)
  const rows = [
    ...part.relics.map((r) => <RelicRow key={r.name} relic={r} />),
    ...others.map((d, i) => (
      <li key={i}>
        <span className="tag">{sectionLabel(d.section)}</span>
        <span className="where">
          {d.source}
          {d.detail && <small> · {d.detail}</small>}
        </span>
        <span className="chance" title={d.source_chance != null ? `${pct(d.source_chance)} ${t('de drop', 'drop chance')} × ${pct(d.chance)}` : d.rarity ?? ''}>
          {pct(effectiveChance(d))}
        </span>
      </li>
    )),
  ]
  const hidden = rows.length - 1
  return (
    <div className="drop-part">
      {label && <h4>{label}</h4>}
      <ul className="drop-list">{open ? rows : rows.slice(0, 1)}</ul>
      {hidden > 0 && (
        <button className="drop-more" aria-expanded={open} aria-label={`${open ? t('Menos fontes', 'Fewer sources') : t(`Mais ${hidden} fontes`, `${hidden} more sources`)}: ${label ?? base}`} onClick={() => setOpen(!open)}>
          {open ? t('Menos', 'Less') : t(`Mais ${hidden}`, `${hidden} more`)}
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M1.5 3.5 5 7l3.5-3.5" />
          </svg>
        </button>
      )}
    </div>
  )
}

function RelicRow({ relic }: { relic: Relic }) {
  const [open, setOpen] = useState(false)
  return (
    <li className={`relic${relic.available === false ? ' vaulted' : ''}`}>
      <span className="tag">{relic.available === false ? t('Fora de circulação', 'Vaulted') : t('Relíquia', 'Relic')}</span>
      <span className="where">
        <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {relic.name}
        </button>
        <small>
          {' '}
          · {relic.chances.map((c) => `${refinementLabel(c.refinement)} ${pct(c.chance)}`).join(' · ')}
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
              {t(
                'Relíquia fora de circulação (vaulted): não cai em nenhuma missão hoje. Dá para conseguir por troca com outros jogadores ou quando a DE trouxer de volta.',
                'Vaulted relic: it does not drop in any mission today. You can trade for it with other players or wait for DE to bring it back.',
              )}
            </p>
          ) : (
            <ul className="drop-list">
              {[...res.items]
                .sort((a, b) => effectiveChance(b) - effectiveChance(a))
                .slice(0, 6)
                .map((d, i) => (
                  <li key={i}>
                    <span className="tag">{sectionLabel(d.section)}</span>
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
