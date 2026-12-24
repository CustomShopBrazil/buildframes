import { useMemo, useState } from 'react'
import { api } from '../api'
import { Backup } from '../components/Backup'
import { Drawer } from '../components/Drawer'
import { DropsPanel } from '../components/Drops'
import { ModCard } from '../components/ModCard'
import { AsyncView, useAsync } from '../components/ui'
import { WikiLink } from '../components/WikiLink'
import { progress, useProgress } from '../lib/progress'
import type { Mod } from '../types'

/** Grupos de tipo de mod (o `type` da DE). */
const GROUPS: { id: string; label: string; types: string[] }[] = [
  { id: 'warframe', label: 'Warframe', types: ['WARFRAME'] },
  { id: 'aura', label: 'Aura', types: ['AURA'] },
  { id: 'primary', label: 'Primária', types: ['PRIMARY'] },
  { id: 'secondary', label: 'Secundária', types: ['SECONDARY'] },
  { id: 'melee', label: 'Corpo a corpo', types: ['MELEE'] },
  { id: 'stance', label: 'Postura', types: ['STANCE'] },
  { id: 'companion', label: 'Companheiros', types: ['SENTINEL', 'KAVAT', 'KUBROW'] },
  { id: 'archwing', label: 'Archwing', types: ['ARCHWING', 'ARCH-GUN', 'ARCH-MELEE'] },
  { id: 'other', label: 'Outros', types: [] },
]
const KNOWN = new Set(GROUPS.flatMap((g) => g.types))

const groupOf = (m: Mod) => GROUPS.find((g) => g.types.includes(m.type ?? ''))?.id ?? 'other'

type Filter = 'missing' | 'owned' | 'all'
const PAGE = 96

export default function ModsCollection() {
  const all = useAsync(() => api.allMods(), [])
  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">Coleção</div>
          <h1>Mods</h1>
          <p>Marque os mods que você já tem. Clique num mod para ver onde ele cai, pela tabela de drops oficial da DE.</p>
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
  const [open, setOpen] = useState<Mod | null>(null)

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

  const q = query.trim().toLowerCase()
  const visible = mods.filter((m) => {
    const has = !!p.mods[m.unique_name]
    return (
      // busca procura em todos os grupos
      (q ? m.name.toLowerCase().includes(q) : group === 'other' ? !KNOWN.has(m.type ?? '') : groupOf(m) === group) &&
      (filter === 'all' || (filter === 'owned' ? has : !has))
    )
  })

  return (
    <div className="mastery">
      <aside className="side">
        <section className="panel summary" aria-label="Resumo">
          <div className="kicker">Mods que você tem</div>
          <div className="big">
            {owned}
            <small>/{mods.length}</small>
          </div>
          <ul className="cat-progress">
            {GROUPS.map((g) => {
              const t = counts[g.id] ?? { total: 0, owned: 0 }
              return (
                <li key={g.id}>
                  <span>{g.label}</span>
                  <span className="num">
                    {t.owned}/{t.total}
                  </span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${t.total ? (t.owned / t.total) * 100 : 0}%` }} />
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
          <div className="tabs" role="tablist" aria-label="Tipo de mod">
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
                {g.label}
              </button>
            ))}
          </div>
        </div>
        <div className="toolbar">
          <input
            className="input"
            type="search"
            placeholder="Buscar mod em todos os tipos…"
            aria-label="Buscar mod"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(PAGE)
            }}
          />
          <div className="chips-filter" role="group" aria-label="Status">
            {(
              [
                ['missing', 'Não tenho'],
                ['owned', 'Tenho'],
                ['all', 'Todos'],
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
          <div className="panel empty">{filter === 'missing' ? 'Você tem todos daqui. 🎉' : 'Nada encontrado.'}</div>
        ) : (
          <div className="mod-list collection">
            {visible.slice(0, limit).map((m) => {
              const has = !!p.mods[m.unique_name]
              return (
                <div key={m.unique_name} className={`collect${has ? ' has' : ''}`}>
                  <ModCard mod={m} onPick={setOpen} />
                  <button
                    className="status owned"
                    aria-pressed={has}
                    aria-label={`Tenho ${m.name}`}
                    onClick={() => progress.setMod(m.unique_name, !has)}
                  >
                    {has ? 'Tenho ✓' : 'Tenho'}
                  </button>
                  <WikiLink name={m.name_en} />
                </div>
              )
            })}
          </div>
        )}
        {visible.length > limit && (
          <button className="btn ghost more" onClick={() => setLimit(limit + PAGE)}>
            Mostrar mais ({visible.length - limit})
          </button>
        )}
      </div>

      {open && (
        <Drawer title={open.name} onClose={() => setOpen(null)}>
          <div className="drawer-mod">
            <ModCard mod={open} />
          </div>
          <div className="actions">
            <button
              className="status owned"
              aria-pressed={!!p.mods[open.unique_name]}
              aria-label={`Tenho ${open.name}`}
              onClick={() => progress.setMod(open.unique_name, !p.mods[open.unique_name])}
            >
              {p.mods[open.unique_name] ? 'Tenho ✓' : 'Tenho'}
            </button>
            <WikiLink name={open.name_en} label="Abrir na wiki" className="btn ghost" />
          </div>
          <h3>Onde conseguir</h3>
          <DropsPanel uniqueName={open.unique_name} kind="mod" />
        </Drawer>
      )}
    </div>
  )
}
