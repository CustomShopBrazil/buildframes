import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { Backup } from '../components/Backup'
import { MASTERY_CATEGORIES } from '../components/labels'
import { ItemDrawer, MasteryCard } from '../components/MasteryCard'
import { AsyncView, useAsync } from '../components/ui'
import { t, tr, useLang } from '../lib/i18n'
import { byName, matchesName } from '../lib/names'
import { formatStat } from '../lib/stats'
import { rankFromXp } from '../lib/mastery'
import { progress, useProgress } from '../lib/progress'
import { tallyIntrinsics, tallyNodes } from '../lib/starChart'
import { STATUS_FILTERS, matchesStatus, type StatusFilter } from '../lib/statusFilter'
import type { MasteryCatalog, MasteryItem } from '../types'

type Sort = 'name' | 'mr' | 'xp'

const PAGE = 120
const int = (n: number) => formatStat(n, 'int')

export default function Mastery() {
  const all = useAsync(() => api.mastery(), [])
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
      <AsyncView state={all}>{(catalog) => <MasteryBoard catalog={catalog} />}</AsyncView>
    </>
  )
}

function MasteryBoard({ catalog: { items, nodes } }: { catalog: MasteryCatalog }) {
  const p = useProgress()
  const lang = useLang()
  const [category, setCategory] = useState('all')
  const [filter, setFilter] = useState<StatusFilter>('todo')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('name')
  const [limit, setLimit] = useState(PAGE)
  const [open, setOpen] = useState<MasteryItem | null>(null)

  const totals = useMemo(() => {
    const byCat = new Map<string, { total: number; owned: number; mastered: number }>()
    let xp = 0
    let left = 0
    for (const i of items) {
      const c = byCat.get(i.category) ?? { total: 0, owned: 0, mastered: 0 }
      const st = p.items[i.unique_name]
      c.total++
      if (st) c.owned++
      if (st === 'mastered') {
        c.mastered++
        xp += i.mastery_xp
      } else {
        left += i.mastery_xp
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
            matchesStatus(filter, p.items[i.unique_name]) &&
            (!q || matchesName(i, q)),
        )
        .sort((a, b) =>
          sort === 'mr'
            ? a.mastery_req - b.mastery_req || byName(a, b)
            : sort === 'xp'
              ? b.mastery_xp - a.mastery_xp || byName(a, b)
              : byName(a, b),
        ),
    [items, category, filter, q, sort, p.items, lang],
  )
  // o resto da maestria: mapa, Steel Path e Intrínsecos
  const others = [
    { to: '/planets', label: t('Mapa normal', 'Normal star chart'), n: tallyNodes(nodes, p.nodes) },
    { to: '/planets?v=steel', label: 'Steel Path', n: tallyNodes(nodes, p.steel) },
    { to: '/planets?v=intrinsics', label: t('Intrínsecos', 'Intrinsics'), n: tallyIntrinsics(p.intrinsics) },
  ]
  const xp = others.reduce((sum, o) => sum + o.n.xp, totals.xp)
  const left = others.reduce((sum, o) => sum + o.n.totalXp - o.n.xp, totals.left)
  const rank = rankFromXp(xp)
  const mastered = [...totals.byCat.values()].reduce((n, c) => n + c.mastered, 0)
  const owned = [...totals.byCat.values()].reduce((n, c) => n + c.owned, 0)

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
              <b>{int(xp)}</b> {t('XP de maestria', 'mastery XP')}
            </span>
            <span className="muted">
              ≈ {rank.label}{' '}
              {t(
                `· faltam ${int(rank.missing)} para o próximo`,
                `· ${int(rank.missing)} to the next`,
              )}
            </span>
          </div>
          <span className="bar" aria-hidden="true">
            <i style={{ width: `${rank.progress * 100}%` }} />
          </span>
          <p className="muted">
            {t('Ainda há', 'There is still')} <b>{int(left)}</b>{' '}
            {t('XP em tudo que falta: itens, mapa, Steel Path e Intrínsecos.', 'XP in everything left: items, star chart, Steel Path and intrinsics.')}
          </p>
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
        <nav className="panel groups" aria-label={t('Categorias', 'Categories')}>
          <h3>{t('Itens', 'Items')}</h3>
          <ul>
            {[{ id: 'all', label: ['Todos', 'All'] as const }, ...MASTERY_CATEGORIES].map((c) => {
              const n = c.id === 'all' ? { total: items.length, owned, mastered } : totals.byCat.get(c.id)
              if (!n?.total) return null
              return (
                <li key={c.id}>
                  <button
                    className="group"
                    aria-pressed={c.id === category}
                    onClick={() => {
                      setCategory(c.id)
                      setLimit(PAGE)
                    }}
                  >
                    <span>{tr(c.label)}</span>
                    <span className="num">
                      {n.mastered}/{n.total}
                    </span>
                    <span className="bar" aria-hidden="true">
                      <i style={{ width: `${(n.mastered / n.total) * 100}%` }} />
                      <i className="owned" style={{ width: `${((n.owned - n.mastered) / n.total) * 100}%` }} />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <h3>{t('Mapa e Intrínsecos', 'Star chart and intrinsics')}</h3>
          <ul>
            {others.map((o) => (
              <li key={o.to}>
                <Link className="group" to={o.to}>
                  <span>{o.label} ›</span>
                  <span className="num">
                    {o.n.done}/{o.n.total}
                  </span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${o.n.total ? (o.n.done / o.n.total) * 100 : 0}%` }} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <section className="panel">
          <h3>Backup</h3>
          <Backup />
        </section>
      </aside>

      <div className="workbench">
        <div className="toolbar">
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
            {visible.slice(0, limit).map((i) => (
              <MasteryCard
                key={i.unique_name}
                item={i}
                xp={i.mastery_xp}
                status={p.items[i.unique_name]}
                mr={p.mr}
                onOpen={() => setOpen(i)}
              />
            ))}
          </div>
        )}
        {visible.length > limit && (
          <button className="btn ghost more" onClick={() => setLimit(limit + PAGE)}>
            {t('Mostrar mais', 'Show more')} ({visible.length - limit})
          </button>
        )}
      </div>

      {open && <ItemDrawer item={open} stats={open.buildable} xp={open.mastery_xp} status={p.items[open.unique_name]} mr={p.mr} onClose={() => setOpen(null)} />}
    </div>
  )
}
