import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { Backup } from '../components/Backup'
import { Drawer } from '../components/Drawer'
import { DropsPanel } from '../components/Drops'
import { Placeholder } from '../components/Icons'
import { CATEGORIES, categoryLabel, classLabel, itemLink } from '../components/labels'
import { StatusButtons } from '../components/StatusButtons'
import { AsyncView, useAsync } from '../components/ui'
import { WikiLink } from '../components/WikiLink'
import { t, tr, useLang, type Text } from '../lib/i18n'
import { byName, displayName, matchesName } from '../lib/names'
import { formatStat } from '../lib/stats'
import { itemXp, rankFromXp } from '../lib/mastery'
import { progress, useProgress, type Progress } from '../lib/progress'
import type { ArsenalItem, Category } from '../types'

type StatusFilter = 'todo' | 'missing' | 'leveling' | 'mastered' | 'all'

const STATUS_FILTERS: { id: StatusFilter; label: Text }[] = [
  { id: 'todo', label: ['Falta mestrar', 'To master'] },
  { id: 'missing', label: ['Não tenho', 'Not owned'] },
  { id: 'leveling', label: ['Tenho, falta mestrar', 'Owned, to master'] },
  { id: 'mastered', label: ['Mestrados', 'Mastered'] },
  { id: 'all', label: ['Todos', 'All'] },
]

type Sort = 'name' | 'mr' | 'xp'

const PAGE = 120
const int = (n: number) => formatStat(n, 'int')

function matches(filter: StatusFilter, status: Progress['items'][string] | undefined) {
  switch (filter) {
    case 'todo':
      return status !== 'mastered'
    case 'missing':
      return status === undefined
    case 'leveling':
      return status === 'owned'
    case 'mastered':
      return status === 'mastered'
    default:
      return true
  }
}

export default function Mastery() {
  const all = useAsync(() => api.arsenal(), [])
  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">{t('Maestria', 'Mastery')}</div>
          <h1>{t('O que falta mestrar', 'What’s left to master')}</h1>
          <p>
            {t(
              'Marque o que você já tem e o que já mestrou. O site mostra o que falta, quanto XP de maestria isso vale e onde cada item cai, pela tabela de drops oficial da DE.',
              'Mark what you own and what you have mastered. The site shows what is left, how much mastery XP it is worth and where each item drops, from DE’s official drop table.',
            )}
          </p>
        </div>
      </div>
      <AsyncView state={all}>{(items) => <MasteryBoard items={items} />}</AsyncView>
    </>
  )
}

function MasteryBoard({ items }: { items: ArsenalItem[] }) {
  const p = useProgress()
  const lang = useLang()
  const [category, setCategory] = useState<Category | 'all'>('all')
  const [filter, setFilter] = useState<StatusFilter>('todo')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('name')
  const [limit, setLimit] = useState(PAGE)
  const [open, setOpen] = useState<ArsenalItem | null>(null)

  const totals = useMemo(() => {
    const byCat = new Map<Category, { total: number; owned: number; mastered: number }>()
    let xp = 0
    let left = 0
    for (const i of items) {
      const c = byCat.get(i.category) ?? { total: 0, owned: 0, mastered: 0 }
      const st = p.items[i.unique_name]
      c.total++
      if (st) c.owned++
      if (st === 'mastered') {
        c.mastered++
        xp += itemXp(i)
      } else {
        left += itemXp(i)
      }
      byCat.set(i.category, c)
    }
    return { byCat, xp, left }
  }, [items, p.items])

  const q = query.trim().toLowerCase()
  const visible = useMemo(
    () =>
      items
        .filter(
          (i) =>
            (category === 'all' || i.category === category) &&
            matches(filter, p.items[i.unique_name]) &&
            (!q || matchesName(i, q)),
        )
        .sort((a, b) =>
          sort === 'mr'
            ? a.mastery_req - b.mastery_req || byName(a, b)
            : sort === 'xp'
              ? itemXp(b) - itemXp(a) || byName(a, b)
              : byName(a, b),
        ),
    [items, category, filter, q, sort, p.items, lang],
  )
  const rank = rankFromXp(totals.xp)
  const mastered = [...totals.byCat.values()].reduce((n, c) => n + c.mastered, 0)

  return (
    <div className="mastery">
      <aside className="side">
        <section className="panel summary" aria-label={t('Resumo', 'Summary')}>
          <div className="kicker">{t('Itens mestrados', 'Items mastered')}</div>
          <div className="big">
            {mastered}
            <small>/{items.length}</small>
          </div>
          <div className="xp">
            <span>
              <b>{int(totals.xp)}</b> {t('XP de maestria', 'mastery XP')}
            </span>
            <span className="muted">
              ≈ {rank.label}{' '}
              {t(
                `só com itens · faltam ${int(rank.missing)} para o próximo`,
                `from items alone · ${int(rank.missing)} to the next`,
              )}
            </span>
          </div>
          <span className="bar" aria-hidden="true">
            <i style={{ width: `${rank.progress * 100}%` }} />
          </span>
          <p className="muted">
            {t('Ainda há', 'There is still')} <b>{int(totals.left)}</b>{' '}
            {t(
              'XP nos itens que faltam. Star Chart, intrínsecos e outros equipamentos (companheiros, Archwing, Necramech) também dão XP no jogo.',
              'XP in the remaining items. The Star Chart, intrinsics and other gear (companions, Archwing, Necramech) also give XP in game.',
            )}
          </p>
          <ul className="cat-progress">
            {CATEGORIES.map((c) => {
              const n = totals.byCat.get(c.id) ?? { total: 0, owned: 0, mastered: 0 }
              return (
                <li key={c.id}>
                  <span>{tr(c.label)}</span>
                  <span className="num">
                    {n.mastered}/{n.total}
                  </span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${n.total ? (n.mastered / n.total) * 100 : 0}%` }} />
                    <i className="owned" style={{ width: `${n.total ? ((n.owned - n.mastered) / n.total) * 100 : 0}%` }} />
                  </span>
                </li>
              )
            })}
          </ul>
          <label className="mr-input">
            <span>{t('Meu MR no jogo', 'My in-game MR')}</span>
            <input
              className="input"
              type="number"
              min={0}
              max={60}
              placeholder="—"
              value={p.mr ?? ''}
              onChange={(e) => {
                const v = e.target.value === '' ? null : Math.max(0, Math.min(60, Math.trunc(Number(e.target.value))))
                progress.setMr(v)
              }}
            />
          </label>
          <p className="note">{t('Com o MR preenchido, os itens que exigem MR maior ficam marcados.', 'With your MR filled in, items that need a higher MR are flagged.')}</p>
        </section>
        <section className="panel">
          <h3>Backup</h3>
          <Backup />
        </section>
      </aside>

      <div className="workbench">
        <div className="toolbar">
          <div className="tabs" role="tablist" aria-label={t('Categoria', 'Category')}>
            {[{ id: 'all' as const, label: ['Todos', 'All'] as const }, ...CATEGORIES].map((c) => (
              <button
                key={c.id}
                role="tab"
                className="tab"
                aria-selected={c.id === category}
                onClick={() => {
                  setCategory(c.id)
                  setLimit(PAGE)
                }}
              >
                {tr(c.label)}
              </button>
            ))}
          </div>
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
        </div>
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
          <label className="sort">
            {t('Ordenar', 'Sort')}
            <select className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t('Ordenar', 'Sort')}>
              <option value="name">{t('Nome', 'Name')}</option>
              <option value="mr">{t('MR exigido', 'Required MR')}</option>
              <option value="xp">{t('XP de maestria', 'Mastery XP')}</option>
            </select>
          </label>
          <span className="muted count">{visible.length} {t('itens', 'items')}</span>
        </div>

        {visible.length === 0 ? (
          <div className="panel empty">{filter === 'todo' ? t('Tudo mestrado aqui. 🎉', 'Everything here is mastered. 🎉') : t('Nada encontrado.', 'Nothing found.')}</div>
        ) : (
          <div className="grid-items mastery-grid">
            {visible.slice(0, limit).map((i) => {
              const st = p.items[i.unique_name]
              const locked = p.mr != null && i.mastery_req > p.mr
              return (
                <div
                  key={i.unique_name}
                  className={['item-card', 'mastery-card', st ?? 'missing'].join(' ')}
                  role="button"
                  tabIndex={0}
                  aria-label={`${t('Detalhes de', 'Details for')} ${displayName(i)}`}
                  onClick={() => setOpen(i)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(i))}
                >
                  {st === 'mastered' && <span className="badge done">{t('Mestrado', 'Mastered')}</span>}
                  {locked && <span className="badge lock">MR {i.mastery_req}</span>}
                  <div className="thumb">{i.image ? <img src={i.image} alt="" loading="lazy" /> : <Placeholder />}</div>
                  <div className="name">{displayName(i)}</div>
                  <div className="meta">
                    {categoryLabel(i.category)} · {int(itemXp(i))} XP
                  </div>
                  <StatusButtons uniqueName={i.unique_name} status={st} name={displayName(i)} />
                  <WikiLink name={i.name_en} />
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

      {open && <ItemDrawer item={open} status={p.items[open.unique_name]} mr={p.mr} onClose={() => setOpen(null)} />}
    </div>
  )
}

function ItemDrawer({
  item,
  status,
  mr,
  onClose,
}: {
  item: ArsenalItem
  status: Progress['items'][string] | undefined
  mr: number | null
  onClose: () => void
}) {
  return (
    <Drawer title={displayName(item)} onClose={onClose}>
      <div className="drawer-head">
        <div className="thumb">{item.image ? <img src={item.image} alt="" /> : <Placeholder size={90} />}</div>
        <div>
          <div className="kicker">
            {categoryLabel(item.category)}
            {item.weapon_class ? ` · ${classLabel(item.weapon_class)}` : ''}
          </div>
          <h2>{displayName(item)}</h2>
          <div className="chips">
            <span className={`chip${mr != null && item.mastery_req > mr ? ' warn' : ''}`}>MR {item.mastery_req}</span>
            <span className="chip">{int(itemXp(item))} {t('XP de maestria', 'mastery XP')}</span>
            <span className="chip">Rank {item.max_rank ?? 30}</span>
          </div>
          <StatusButtons uniqueName={item.unique_name} status={status} name={displayName(item)} />
        </div>
      </div>
      <h3>{t('Onde conseguir', 'Where to get it')}</h3>
      <DropsPanel uniqueName={item.unique_name} kind="item" />
      <div className="actions drawer-actions">
        <Link className="btn ghost" to={itemLink(item.unique_name)}>
          {t('Ver atributos', 'View stats')}
        </Link>
        <WikiLink name={item.name_en} label={t('Abrir na wiki', 'Open on the wiki')} className="btn ghost" />
      </div>
    </Drawer>
  )
}
