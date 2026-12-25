import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import { Placeholder } from '../components/Icons'
import { CATEGORIES, classLabel, itemLink } from '../components/labels'
import { AsyncView, useAsync } from '../components/ui'
import { t, tr } from '../lib/i18n'
import { byName, displayName, matchesName } from '../lib/names'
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
          <h1>{t('Escolha o equipamento', 'Choose your gear')}</h1>
          <p>{t('Warframes e armas do jogo, atualizados direto dos dados oficiais.', 'The game’s warframes and weapons, updated straight from the official data.')}</p>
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
    .filter((i) => i.category === category && (!q || matchesName(i, q)))
    .sort(byName)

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
              {tr(c.label)}
              <small>{counts[c.id] ?? 0}</small>
            </button>
          ))}
        </div>
        <input
          className="input"
          type="search"
          placeholder={t('Buscar pelo nome…', 'Search by name…')}
          aria-label={t('Buscar', 'Search')}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </div>
      {visible.length === 0 ? (
        <div className="panel empty">{t('Nada encontrado.', 'Nothing found.')}</div>
      ) : (
        <div className="grid-items">
          {visible.map((i) => (
            <Link key={i.unique_name} to={itemLink(i.unique_name)} className="item-card">
              <div className="thumb">
                {i.image ? <img src={i.image} alt="" loading="lazy" /> : <Placeholder />}
              </div>
              <div className="name">{displayName(i)}</div>
              <div className="meta">
                {i.weapon_class ? `${classLabel(i.weapon_class)} · ` : ''}MR {i.mastery_req}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
