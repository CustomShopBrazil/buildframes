import { useMemo, useState } from 'react'
import { api } from '../api'
import { Backup } from '../components/Backup'
import { Drawer } from '../components/Drawer'
import { DropsPanel } from '../components/Drops'
import { ModCard } from '../components/ModCard'
import { AsyncView, useAsync } from '../components/ui'
import { WikiLink } from '../components/WikiLink'
import { t, tr, useLang, type Text } from '../lib/i18n'
import { byName, displayName, matchesName } from '../lib/names'
import { progress, useProgress } from '../lib/progress'
import type { Mod } from '../types'

/** Grupos de tipo de mod (o `type` da DE). */
const GROUPS: { id: string; label: Text; types: string[] }[] = [
  { id: 'warframe', label: ['Warframe', 'Warframe'], types: ['WARFRAME'] },
  { id: 'aura', label: ['Aura', 'Aura'], types: ['AURA'] },
  { id: 'primary', label: ['Primária', 'Primary'], types: ['PRIMARY'] },
  { id: 'secondary', label: ['Secundária', 'Secondary'], types: ['SECONDARY'] },
  { id: 'melee', label: ['Corpo a corpo', 'Melee'], types: ['MELEE'] },
  { id: 'stance', label: ['Postura', 'Stance'], types: ['STANCE'] },
  { id: 'companion', label: ['Companheiros', 'Companions'], types: ['SENTINEL', 'KAVAT', 'KUBROW'] },
  { id: 'archwing', label: ['Archwing', 'Archwing'], types: ['ARCHWING', 'ARCH-GUN', 'ARCH-MELEE'] },
  { id: 'other', label: ['Outros', 'Other'], types: [] },
]
const KNOWN = new Set(GROUPS.flatMap((g) => g.types))

const groupOf = (m: Mod) => GROUPS.find((g) => g.types.includes(m.type ?? ''))?.id ?? 'other'

type Filter = 'missing' | 'owned' | 'all'
const PAGE = 96

export default function ModsCollection() {
  const lang = useLang()
  const all = useAsync(() => api.allMods(), [lang])
  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">{t('Coleção', 'Collection')}</div>
          <h1>Mods</h1>
          <p>{t('Marque os mods que você já tem. Clique num mod para ver onde ele cai, pela tabela de drops oficial da DE.', 'Mark the mods you own. Click a mod to see where it drops, from DE’s official drop table.')}</p>
        </div>
      </div>
      <AsyncView state={all}>{(mods) => <Collection mods={mods} />}</AsyncView>
    </>
  )
}

function Collection({ mods }: { mods: Mod[] }) {
  const p = useProgress()
  const [group, setGroup] = useState('warframe')
  const [filter, setFilter] = useState<Filter>('missing')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [openId, setOpenId] = useState<string | null>(null)
  // pelo id: ao trocar o idioma, o painel aberto passa a mostrar o mod traduzido
  const open = mods.find((m) => m.unique_name === openId)

  const counts = useMemo(() => {
    const c: Record<string, { total: number; owned: number }> = {}
    for (const m of mods) {
      const g = (c[groupOf(m)] ??= { total: 0, owned: 0 })
      g.total++
      if (p.mods[m.unique_name]) g.owned++
    }
    return c
  }, [mods, p.mods])
  const owned = mods.filter((m) => p.mods[m.unique_name]).length

  // a cada lista nova (inclusive ao trocar o idioma)
  const sorted = useMemo(() => [...mods].sort(byName), [mods])
  const q = query.trim().toLowerCase()
  const visible = sorted.filter((m) => {
    const has = !!p.mods[m.unique_name]
    return (
      // busca procura em todos os grupos
      (q ? matchesName(m, q) : group === 'other' ? !KNOWN.has(m.type ?? '') : groupOf(m) === group) &&
      (filter === 'all' || (filter === 'owned' ? has : !has))
    )
  })

  return (
    <div className="mastery">
      <aside className="side">
        <section className="panel summary" aria-label={t('Resumo', 'Summary')}>
          <div className="kicker">{t('Mods que você tem', 'Mods you own')}</div>
          <div className="big">
            {owned}
            <small>/{mods.length}</small>
          </div>
          <ul className="cat-progress">
            {GROUPS.map((g) => {
              const n = counts[g.id] ?? { total: 0, owned: 0 }
              return (
                <li key={g.id}>
                  <span>{tr(g.label)}</span>
                  <span className="num">
                    {n.owned}/{n.total}
                  </span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${n.total ? (n.owned / n.total) * 100 : 0}%` }} />
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
        <section className="panel">
          <h3>Backup</h3>
          <Backup />
        </section>
      </aside>

      <div className="workbench">
        <div className="toolbar">
          <div className="tabs" role="tablist" aria-label={t('Tipo de mod', 'Mod type')}>
            {GROUPS.map((g) => (
              <button
                key={g.id}
                role="tab"
                className="tab"
                aria-selected={!q && g.id === group}
                onClick={() => {
                  setGroup(g.id)
                  setLimit(PAGE)
                }}
              >
                {tr(g.label)}
              </button>
            ))}
          </div>
        </div>
        <div className="toolbar">
          <input
            className="input"
            type="search"
            placeholder={t('Buscar mod em todos os tipos…', 'Search mods of every type…')}
            aria-label={t('Buscar mod', 'Search mods')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(PAGE)
            }}
          />
          <div className="chips-filter" role="group" aria-label="Status">
            {(
              [
                ['missing', t('Não tenho', 'Not owned')],
                ['owned', t('Tenho', 'Owned')],
                ['all', t('Todos', 'All')],
              ] as const
            ).map(([id, label]) => (
              <button key={id} className="chip-btn" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                {label}
              </button>
            ))}
          </div>
          <span className="muted count">{visible.length} mods</span>
        </div>

        {visible.length === 0 ? (
          <div className="panel empty">{filter === 'missing' ? t('Você tem todos daqui. 🎉', 'You own everything here. 🎉') : t('Nada encontrado.', 'Nothing found.')}</div>
        ) : (
          <div className="mod-list collection">
            {visible.slice(0, limit).map((m) => {
              const has = !!p.mods[m.unique_name]
              return (
                <div key={m.unique_name} className={`collect${has ? ' has' : ''}`}>
                  <ModCard mod={m} onPick={() => setOpenId(m.unique_name)} />
                  <button
                    className="status owned"
                    aria-pressed={has}
                    aria-label={`${t('Tenho', 'Owned:')} ${displayName(m)}`}
                    onClick={() => progress.setMod(m.unique_name, !has)}
                  >
                    {has ? t('Tenho ✓', 'Owned ✓') : t('Tenho', 'Owned')}
                  </button>
                  <WikiLink name={m.name_en} />
                </div>
              )
            })}
          </div>
        )}
        {visible.length > limit && (
          <button className="btn ghost more" onClick={() => setLimit(limit + PAGE)}>
            {t('Mostrar mais', 'Show more')} ({visible.length - limit})
          </button>
        )}
      </div>

      {open && (
        <Drawer title={displayName(open)} onClose={() => setOpenId(null)}>
          <div className="drawer-mod">
            <ModCard mod={open} />
          </div>
          <div className="actions">
            <button
              className="status owned"
              aria-pressed={!!p.mods[open.unique_name]}
              aria-label={`${t('Tenho', 'Owned:')} ${displayName(open)}`}
              onClick={() => progress.setMod(open.unique_name, !p.mods[open.unique_name])}
            >
              {p.mods[open.unique_name] ? t('Tenho ✓', 'Owned ✓') : t('Tenho', 'Owned')}
            </button>
            <WikiLink name={open.name_en} label={t('Abrir na wiki', 'Open on the wiki')} className="btn ghost" />
          </div>
          <h3>{t('Onde conseguir', 'Where to get it')}</h3>
          <DropsPanel uniqueName={open.unique_name} kind="mod" />
        </Drawer>
      )}
    </div>
  )
}
