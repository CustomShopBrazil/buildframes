import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { Backup } from '../components/Backup'
import { Drawer } from '../components/Drawer'
import { DropsPanel } from '../components/Drops'
import { Placeholder } from '../components/Icons'
import { CATEGORIES, CATEGORY_LABEL, CLASS_LABEL, itemLink } from '../components/labels'
import { StatusButtons } from '../components/StatusButtons'
import { AsyncView, useAsync } from '../components/ui'
import { WikiLink } from '../components/WikiLink'
import { formatStat } from '../lib/stats'
import { itemXp, rankFromXp } from '../lib/mastery'
import { progress, useProgress, type Progress } from '../lib/progress'
import type { ArsenalItem, Category } from '../types'

type StatusFilter = 'todo' | 'missing' | 'leveling' | 'mastered' | 'all'

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'todo', label: 'Falta mestrar' },
  { id: 'missing', label: 'Não tenho' },
  { id: 'leveling', label: 'Tenho, falta mestrar' },
  { id: 'mastered', label: 'Mestrados' },
  { id: 'all', label: 'Todos' },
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
          <div className="kicker">Maestria</div>
          <h1>O que falta mestrar</h1>
          <p>
            Marque o que você já tem e o que já mestrou. O site mostra o que falta, quanto XP de maestria isso vale e onde
            cada item cai, pela tabela de drops oficial da DE.
          </p>
        </div>
      </div>
      <AsyncView state={all}>{(items) => <MasteryBoard items={items} />}</AsyncView>
    </>
  )
}

function MasteryBoard({ items }: { items: ArsenalItem[] }) {
  const p = useProgress()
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
            (!q || i.name.toLowerCase().includes(q)),
        )
        .sort((a, b) =>
          sort === 'mr'
            ? a.mastery_req - b.mastery_req || a.name.localeCompare(b.name)
            : sort === 'xp'
              ? itemXp(b) - itemXp(a) || a.name.localeCompare(b.name)
              : a.name.localeCompare(b.name),
        ),
    [items, category, filter, q, sort, p.items],
  )
  const rank = rankFromXp(totals.xp)
  const mastered = [...totals.byCat.values()].reduce((n, c) => n + c.mastered, 0)

  return (
    <div className="mastery">
      <aside className="side">
        <section className="panel summary" aria-label="Resumo">
          <div className="kicker">Itens mestrados</div>
          <div className="big">
            {mastered}
            <small>/{items.length}</small>
          </div>
          <div className="xp">
            <span>
              <b>{int(totals.xp)}</b> XP de maestria
            </span>
            <span className="muted">
              ≈ {rank.label} só com itens · faltam {int(rank.missing)} para o próximo
            </span>
          </div>
          <span className="bar" aria-hidden="true">
            <i style={{ width: `${rank.progress * 100}%` }} />
          </span>
          <p className="muted">
            Ainda há <b>{int(totals.left)}</b> XP nos itens que faltam. Star Chart, intrínsecos e outros equipamentos
            (companheiros, Archwing, Necramech) também dão XP no jogo.
          </p>
          <ul className="cat-progress">
            {CATEGORIES.map((c) => {
              const t = totals.byCat.get(c.id) ?? { total: 0, owned: 0, mastered: 0 }
              return (
                <li key={c.id}>
                  <span>{c.label}</span>
                  <span className="num">
                    {t.mastered}/{t.total}
                  </span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${t.total ? (t.mastered / t.total) * 100 : 0}%` }} />
                    <i className="owned" style={{ width: `${t.total ? ((t.owned - t.mastered) / t.total) * 100 : 0}%` }} />
                  </span>
                </li>
              )
            })}
          </ul>
          <label className="mr-input">
            <span>Meu MR no jogo</span>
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
          <p className="note">Com o MR preenchido, os itens que exigem MR maior ficam marcados.</p>
        </section>
        <section className="panel">
          <h3>Backup</h3>
          <Backup />
        </section>
      </aside>

      <div className="workbench">
        <div className="toolbar">
          <div className="tabs" role="tablist" aria-label="Categoria">
            {[{ id: 'all' as const, label: 'Todos' }, ...CATEGORIES].map((c) => (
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
                {c.label}
              </button>
            ))}
          </div>
          <input
            className="input"
            type="search"
            placeholder="Buscar pelo nome…"
            aria-label="Buscar"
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
                {f.label}
              </button>
            ))}
          </div>
          <label className="sort">
            Ordenar
            <select className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Ordenar">
              <option value="name">Nome</option>
              <option value="mr">MR exigido</option>
              <option value="xp">XP de maestria</option>
            </select>
          </label>
          <span className="muted count">{visible.length} itens</span>
        </div>

        {visible.length === 0 ? (
          <div className="panel empty">{filter === 'todo' ? 'Tudo mestrado aqui. 🎉' : 'Nada encontrado.'}</div>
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
                  aria-label={`Detalhes de ${i.name}`}
                  onClick={() => setOpen(i)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(i))}
                >
                  {st === 'mastered' && <span className="badge done">Mestrado</span>}
                  {locked && <span className="badge lock">MR {i.mastery_req}</span>}
                  <div className="thumb">{i.image ? <img src={i.image} alt="" loading="lazy" /> : <Placeholder />}</div>
                  <div className="name">{i.name}</div>
                  <div className="meta">
                    {CATEGORY_LABEL[i.category]} · {int(itemXp(i))} XP
                  </div>
                  <StatusButtons uniqueName={i.unique_name} status={st} name={i.name} />
                  <WikiLink name={i.name_en} />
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
    <Drawer title={item.name} onClose={onClose}>
      <div className="drawer-head">
        <div className="thumb">{item.image ? <img src={item.image} alt="" /> : <Placeholder size={90} />}</div>
        <div>
          <div className="kicker">
            {CATEGORY_LABEL[item.category]}
            {item.weapon_class ? ` · ${CLASS_LABEL[item.weapon_class] ?? item.weapon_class}` : ''}
          </div>
          <h2>{item.name}</h2>
          <div className="chips">
            <span className={`chip${mr != null && item.mastery_req > mr ? ' warn' : ''}`}>MR {item.mastery_req}</span>
            <span className="chip">{int(itemXp(item))} XP de maestria</span>
            <span className="chip">Rank {item.max_rank ?? 30}</span>
          </div>
          <StatusButtons uniqueName={item.unique_name} status={status} name={item.name} />
        </div>
      </div>
      <h3>Onde conseguir</h3>
      <DropsPanel uniqueName={item.unique_name} kind="item" />
      <div className="actions drawer-actions">
        <Link className="btn ghost" to={itemLink(item.unique_name)}>
          Ver atributos
        </Link>
        <WikiLink name={item.name_en} label="Abrir na wiki" className="btn ghost" />
      </div>
    </Drawer>
  )
}
