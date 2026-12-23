import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import { Placeholder } from '../components/Icons'
import { CATEGORIES, CLASS_LABEL, itemLink } from '../components/labels'
import { AsyncView, useAsync } from '../components/ui'
import type { ArsenalItem, Category } from '../types'

export default function Arsenal() {
  const [params, setParams] = useSearchParams()
  const category = (params.get('cat') as Category | null) ?? 'warframe'
  const [query, setQuery] = useState('')
  const all = useAsync(() => api.arsenal(), [])

  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">Arsenal</div>
          <h1>Escolha o equipamento</h1>
          <p>Warframes e armas do jogo, atualizados direto dos dados oficiais.</p>
        </div>
      </div>
      <AsyncView state={all}>
        {(items) => (
          <ArsenalGrid
            items={items}
            category={category}
            query={query}
            onQuery={setQuery}
            onCategory={(c) => setParams({ cat: c })}
          />
        )}
      </AsyncView>
    </>
  )
}

function ArsenalGrid({
  items,
  category,
  query,
  onQuery,
  onCategory,
}: {
  items: ArsenalItem[]
  category: Category
  query: string
  onQuery: (q: string) => void
  onCategory: (c: Category) => void
}) {
  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const i of items) c[i.category] = (c[i.category] ?? 0) + 1
    return c
  }, [items])
  const q = query.trim().toLowerCase()
  const visible = items
    .filter((i) => i.category === category && (!q || i.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <>
      <div className="toolbar">
        <div className="tabs" role="tablist">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              role="tab"
              className="tab"
              aria-selected={c.id === category}
              onClick={() => onCategory(c.id)}
            >
              {c.label}
              <small>{counts[c.id] ?? 0}</small>
            </button>
          ))}
        </div>
        <input
          className="input"
          type="search"
          placeholder="Buscar pelo nome…"
          aria-label="Buscar"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </div>
      {visible.length === 0 ? (
        <div className="panel empty">Nada encontrado.</div>
      ) : (
        <div className="grid-items">
          {visible.map((i) => (
            <Link key={i.unique_name} to={itemLink(i.unique_name)} className="item-card">
              <div className="thumb">
                {i.image ? <img src={i.image} alt="" loading="lazy" /> : <Placeholder />}
              </div>
              <div className="name">{i.name}</div>
              <div className="meta">
                {i.weapon_class ? `${CLASS_LABEL[i.weapon_class] ?? i.weapon_class} · ` : ''}MR {i.mastery_req}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
