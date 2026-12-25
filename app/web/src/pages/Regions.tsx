import { useMemo, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { api } from '../api'
import { ItemDrawer, MasteryCard } from '../components/MasteryCard'
import { categoryLabel } from '../components/labels'
import { AsyncView, useAsync } from '../components/ui'
import { t, tr, useLang } from '../lib/i18n'
import { byName, matchesName } from '../lib/names'
import { useProgress } from '../lib/progress'
import { groupByRegion, groupByUpdate, regionLabel, type Group } from '../lib/regions'
import { formatStat } from '../lib/stats'
import { STATUS_FILTERS, matchesStatus, type StatusFilter } from '../lib/statusFilter'
import type { MasteryCatalog, MasteryItem } from '../types'

const PAGE = 120
const int = (n: number) => formatStat(n, 'int')

type By = 'region' | 'update'

/** `/regions` e `/updates`: a mesma tela, com o catálogo agrupado de um jeito ou de outro. */
export default function Regions({ by }: { by: By }) {
  const all = useAsync(() => api.mastery(), [])
  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">{t('Maestria', 'Mastery')}</div>
          <h1>{by === 'update' ? t('Maestria por update', 'Mastery by update') : t('Maestria por região', 'Mastery by region')}</h1>
          <p>
            {by === 'update'
              ? t(
                  'Escolha um update e veja tudo que ele trouxe que dá maestria: warframes, armas, companheiros, Archwing, Necramechs e peças modulares.',
                  'Pick an update and see everything it brought that gives mastery: warframes, weapons, companions, Archwing, Necramechs and modular parts.',
                )
              : t(
                  'Escolha uma região e veja tudo que dá maestria nela: warframes, armas, companheiros, Archwing, Necramechs e peças modulares.',
                  'Pick a region and see everything in it that gives mastery: warframes, weapons, companions, Archwing, Necramechs and modular parts.',
                )}
          </p>
        </div>
      </div>
      <AsyncView state={all}>{(catalog) => <RegionBoard by={by} catalog={catalog} />}</AsyncView>
    </>
  )
}

function RegionBoard({ by, catalog: { items, updates } }: { by: By; catalog: MasteryCatalog }) {
  const p = useProgress()
  const lang = useLang()
  // na URL, para dar para voltar e compartilhar a escolha
  const [params, setParams] = useSearchParams()
  const selected = params.get('g')
  const [filter, setFilter] = useState<StatusFilter>('todo')
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [open, setOpen] = useState<MasteryItem | null>(null)

  const sections = useMemo(
    () => (by === 'update' ? groupByUpdate(items, updates) : groupByRegion(items)),
    [by, items, updates, lang],
  )
  const everything: Group = { id: 'all', label: t('Tudo', 'Everything'), items }
  const group = sections.flatMap((s) => s.groups).find((g) => g.id === selected) ?? everything
  const updateName = useMemo(() => new Map(updates.map((u) => [u.id, u.name])), [updates])

  const go = (g: string) => {
    setParams(g === 'all' ? {} : { g })
    setCategory('all')
    setLimit(PAGE)
  }

  const categories = [...new Set(group.items.map((i) => i.category))]
  const q = query.trim().toLowerCase()
  const visible = group.items
    .filter(
      (i) =>
        (category === 'all' || i.category === category) &&
        matchesStatus(filter, p.items[i.unique_name]) &&
        (!q || matchesName(i, q)),
    )
    .sort(byName)
  const left = group.items.filter((i) => p.items[i.unique_name] !== 'mastered')
  const leftXp = left.reduce((n, i) => n + i.mastery_xp, 0)

  const row = (g: Group) => {
    const mastered = g.items.filter((i) => p.items[i.unique_name] === 'mastered').length
    return (
      <li key={g.id}>
        <button className="group" aria-pressed={g.id === group.id} onClick={() => go(g.id)}>
          <span>
            {g.label}
            {g.hint && <small>{g.hint}</small>}
          </span>
          <span className="num">
            {mastered}/{g.items.length}
          </span>
          <span className="bar" aria-hidden="true">
            <i style={{ width: `${(mastered / g.items.length) * 100}%` }} />
          </span>
        </button>
      </li>
    )
  }

  // endereço antigo da aba Por update
  if (by === 'region' && params.get('by') === 'update') {
    return <Navigate to={`/updates${selected ? `?g=${encodeURIComponent(selected)}` : ''}`} replace />
  }

  return (
    <div className="mastery">
      <aside className="side">
        <nav className="panel groups" aria-label={by === 'update' ? 'Updates' : t('Regiões', 'Regions')}>
          <div className="group-scroll">
            <ul>{row(everything)}</ul>
            {sections.map((s, n) => (
              <div key={n}>
                {s.label && <h3>{s.label}</h3>}
                <ul>{s.groups.map(row)}</ul>
              </div>
            ))}
          </div>
        </nav>
      </aside>

      <div className="workbench">
        <section className="panel group-head" aria-label={t('Resumo', 'Summary')}>
          <h2>
            {group.label} {group.hint && <small>{group.hint}</small>}
          </h2>
          <p className="muted">
            {left.length === 0
              ? t('Tudo mestrado aqui. 🎉', 'Everything here is mastered. 🎉')
              : t(
                  `Faltam ${left.length} de ${group.items.length} itens · ${int(leftXp)} XP de maestria`,
                  `${left.length} of ${group.items.length} items left · ${int(leftXp)} mastery XP`,
                )}
          </p>
        </section>
        <div className="toolbar">
          <div className="chips-filter" role="group" aria-label="Status">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                className="chip-btn"
                aria-pressed={filter === f.id}
                onClick={() => {
                  setFilter(f.id)
                  setLimit(PAGE)
                }}
              >
                {tr(f.label)}
              </button>
            ))}
          </div>
          <select
            className="input"
            value={category}
            aria-label={t('Categoria', 'Category')}
            onChange={(e) => {
              setCategory(e.target.value)
              setLimit(PAGE)
            }}
          >
            <option value="all">{t('Todas as categorias', 'All categories')}</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </select>
          <input
            className="input"
            type="search"
            placeholder={t('Buscar pelo nome…', 'Search by name…')}
            aria-label={t('Buscar', 'Search')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(PAGE)
            }}
          />
          <span className="muted count">
            {visible.length} {t('itens', 'items')}
          </span>
        </div>

        {visible.length === 0 ? (
          <div className="panel empty">{t('Nada encontrado com esses filtros.', 'Nothing matches these filters.')}</div>
        ) : (
          <div className="grid-items mastery-grid">
            {visible.slice(0, limit).map((i) => (
              <MasteryCard
                key={i.unique_name}
                item={i}
                xp={i.mastery_xp}
                status={p.items[i.unique_name]}
                mr={p.mr}
                onOpen={() => setOpen(i)}
                // o outro lado do cruzamento: na região, o update; no update, a região
                note={by === 'update' ? i.regions.slice(0, 3).map(regionLabel).join(', ') : updateName.get(i.update ?? '')}
              />
            ))}
          </div>
        )}
        {visible.length > limit && (
          <button className="btn ghost more" onClick={() => setLimit(limit + PAGE)}>
            {t('Mostrar mais', 'Show more')} ({visible.length - limit})
          </button>
        )}
        <p className="note">
          {t(
            'Região: tabela de drops oficial da DE e, para o que não está nela, o texto da ',
            'Region: DE’s official drop table and, for anything not in it, the text of the ',
          )}
          <a href="https://wiki.warframe.com" target="_blank" rel="noopener noreferrer">
            WARFRAME Wiki
          </a>{' '}
          (
          <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" target="_blank" rel="noopener noreferrer license">
            CC BY-NC-SA 3.0
          </a>
          )
          {t(
            ', de onde também vem o update de cada item. As missões do mapa e os Intrínsecos ficam em Planetas.',
            ', which also provides each item’s update. Star chart missions and intrinsics are in Planets.',
          )}
        </p>
      </div>

      {open && (
        <ItemDrawer
          item={open}
          xp={open.mastery_xp}
          status={p.items[open.unique_name]}
          mr={p.mr}
          stats={open.buildable}
          chips={[...(open.update ? [updateName.get(open.update) ?? open.update] : []), ...open.regions.map(regionLabel)]}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}
