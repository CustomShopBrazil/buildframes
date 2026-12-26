import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { AsyncView, useAsync } from '../components/ui'
import { t, tr, useLang } from '../lib/i18n'
import { progress, useProgress } from '../lib/progress'
import {
  INTRINSICS,
  INTRINSIC_MAX,
  INTRINSIC_XP,
  groupByPlanet,
  missionLabel, noXpNotice,
  planetLabel,
  tallyIntrinsics,
  tallyNodes,
  type ChartMode,
  type Planet,
} from '../lib/starChart'
import { formatStat } from '../lib/stats'
import type { StarNode } from '../types'

const int = (n: number) => formatStat(n, 'int')

export default function Planets() {
  const all = useAsync(() => api.mastery(), [])
  const [params, setParams] = useSearchParams()
  const view = params.get('v') === 'steel' ? 'steel' : params.get('v') === 'intrinsics' ? 'intrinsics' : 'normal'
  const tabs = [
    { id: 'normal', label: t('Mapa normal', 'Normal star chart') },
    { id: 'steel', label: 'Steel Path' },
    { id: 'intrinsics', label: t('Intrínsecos', 'Intrinsics') },
  ]
  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">{t('Mapa estelar', 'Star chart')}</div>
          <h1>{t('Planetas e Steel Path', 'Planets and Steel Path')}</h1>
          <p>
            {t(
              'Marque as missões e Junções que já completou. Cada uma dá XP de maestria uma vez no mapa normal e outra no Steel Path.',
              'Mark the missions and Junctions you have completed. Each one gives mastery XP once on the normal star chart and again on the Steel Path.',
            )}
          </p>
        </div>
      </div>
      <div className="tabs chart-tabs" role="tablist" aria-label={t('Mapa', 'Chart')}>
        {tabs.map((x) => (
          <button key={x.id} role="tab" className="tab" aria-selected={view === x.id} onClick={() => setParams(x.id === 'normal' ? {} : { v: x.id })}>
            {x.label}
          </button>
        ))}
      </div>
      {view === 'intrinsics' ? (
        <Intrinsics />
      ) : (
        <AsyncView state={all}>{(catalog) => <Chart key={view} nodes={catalog.nodes} mode={view} />}</AsyncView>
      )}
    </>
  )
}

function Chart({ nodes, mode }: { nodes: StarNode[]; mode: ChartMode }) {
  const p = useProgress()
  useLang()
  const [selected, setSelected] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const planets = useMemo(() => groupByPlanet(nodes), [nodes])
  const done = mode === 'steel' ? p.steel : p.nodes
  const total = tallyNodes(nodes, done)
  if (nodes.length === 0) {
    return <div className="panel empty">{t('As missões ainda estão sendo sincronizadas. Tente de novo em alguns minutos.', 'Missions are still syncing. Try again in a few minutes.')}</div>
  }
  const shown = planets.filter((x) => selected === null || x.id === selected)

  const row = (id: string | null, label: string, list: StarNode[]) => {
    const n = tallyNodes(list, done)
    return (
      <li key={id ?? 'all'}>
        <button className="group" aria-pressed={selected === id} onClick={() => setSelected(id)}>
          <span>{label}</span>
          <span className="num">
            {n.done}/{n.total}
          </span>
          <span className="bar" aria-hidden="true">
            <i style={{ width: `${(n.done / n.total) * 100}%` }} />
          </span>
        </button>
      </li>
    )
  }

  return (
    <div className="mastery">
      <aside className="side">
        <nav className="panel groups" aria-label={t('Planetas', 'Planets')}>
          <ul>
            {row(null, t('Todos', 'All'), nodes)}
            {planets.map((x) => row(x.id, planetLabel(x.id), x.nodes))}
          </ul>
        </nav>
      </aside>
      <div className="workbench">
        <section className="panel group-head" aria-label={t('Resumo', 'Summary')}>
          <h2>{mode === 'steel' ? 'Steel Path' : t('Mapa normal', 'Normal star chart')}</h2>
          <p className="muted">
            {t(
              `${total.done} de ${total.total} missões · ${int(total.xp)} de ${int(total.totalXp)} XP de maestria`,
              `${total.done} of ${total.total} missions · ${int(total.xp)} of ${int(total.totalXp)} mastery XP`,
            )}
          </p>
          <label className="only-pending">
            <input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} />{' '}
            {t('Mostrar só o que falta', 'Show only what is left')}
          </label>
        </section>
        {shown.map((x) => (
          <PlanetPanel key={x.id} planet={x} mode={mode} done={done} pending={pending} />
        ))}
        <p className="note">
          {t(
            'Só aparecem as missões que dão XP: Dark Sectors, Lua, Void, Fortaleza Kuva, Zariman, Duviri, Höllvania e Railjack não dão pelo mapa. Dados da ',
            'Only missions that give XP are listed: Dark Sectors, Lua, the Void, Kuva Fortress, Zariman, Duviri, Höllvania and Railjack nodes give none. Data from the ',
          )}
          <a href="https://wiki.warframe.com/w/Star_Chart" target="_blank" rel="noopener noreferrer">
            WARFRAME Wiki
          </a>{' '}
          (
          <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" target="_blank" rel="noopener noreferrer license">
            CC BY-NC-SA 3.0
          </a>
          ).
        </p>
      </div>
    </div>
  )
}

function PlanetPanel({ planet, mode, done, pending }: { planet: Planet; mode: ChartMode; done: Record<string, true>; pending: boolean }) {
  const [asking, setAsking] = useState(false)
  const label = planetLabel(planet.id)
  const n = tallyNodes(planet.nodes, done)
  const complete = n.done === n.total
  const visible = planet.nodes.filter((x) => !pending || !done[x.id])
  if (visible.length === 0) return null
  const setAll = (on: boolean) =>
    progress.setNodes(
      mode,
      planet.nodes.map((x) => x.id),
      on,
    )
  const noXp = noXpNotice(planet.id)
  const chart = mode === 'steel' ? 'Steel Path' : t('mapa normal', 'normal star chart')
  return (
    <section className="panel planet" aria-label={label}>
      <header>
        <h3>{label}</h3>
        <span className="muted">
          {n.done}/{n.total} · {int(n.xp)}/{int(n.totalXp)} XP
        </span>
        <button className="btn ghost" onClick={() => (complete ? setAsking(true) : setAll(true))}>
          {complete ? t('Desmarcar tudo', 'Unmark all') : t('Marcar tudo', 'Mark all')}
        </button>
      </header>
      {asking && (
        <ConfirmDialog
          title={t(`Desmarcar ${label}?`, `Unmark ${label}?`)}
          message={t(
            `O planeta volta a ficar sem nada feito no ${chart}. Missões: ${n.total} · XP: ${int(n.totalXp)}.`,
            `Nothing will be marked as done here on the ${chart}. Missions: ${n.total} · XP: ${int(n.totalXp)}.`,
          )}
          confirmLabel={t('Desmarcar tudo', 'Unmark all')}
          onConfirm={() => setAll(false)}
          onClose={() => setAsking(false)}
        />
      )}
      <ul className="node-list">
        {visible.map((x) => (
          <li key={x.id}>
            <label className={x.mission_type === 'Solar Rail Junction' ? 'node junction' : 'node'}>
              <input type="checkbox" checked={done[x.id] === true} onChange={(e) => progress.setNodes(mode, [x.id], e.target.checked)} />
              <span className="node-name">
                {x.name}
                <small>{missionLabel(x.mission_type)}</small>
              </span>
              <span className="num">{int(x.mastery_xp)} XP</span>
            </label>
          </li>
        ))}
      </ul>
      {noXp && <p className="note">{noXp}</p>}
    </section>
  )
}

function Intrinsics() {
  const p = useProgress()
  const n = tallyIntrinsics(p.intrinsics)
  return (
    <div className="workbench">
      <section className="panel group-head" aria-label={t('Resumo', 'Summary')}>
        <h2>{t('Intrínsecos', 'Intrinsics')}</h2>
        <p className="muted">
          {t(
            `${n.done} de ${n.total} ranks · ${int(n.xp)} de ${int(n.totalXp)} XP de maestria (${int(INTRINSIC_XP)} por rank)`,
            `${n.done} of ${n.total} ranks · ${int(n.xp)} of ${int(n.totalXp)} mastery XP (${int(INTRINSIC_XP)} per rank)`,
          )}
        </p>
      </section>
      {INTRINSICS.map((g) => (
        <section key={g.label[1]} className="panel planet" aria-label={tr(g.label)}>
          <header>
            <h3>{tr(g.label)}</h3>
          </header>
          <ul className="node-list">
            {g.classes.map((c) => {
              const rank = p.intrinsics[c.id] ?? 0
              return (
                <li key={c.id}>
                  <label className="node">
                    <span className="node-name">
                      {tr(c.label)}
                      <small>{int(rank * INTRINSIC_XP)} XP</small>
                    </span>
                    <select className="input" value={rank} onChange={(e) => progress.setIntrinsic(c.id, Number(e.target.value))}>
                      {Array.from({ length: INTRINSIC_MAX + 1 }, (_, r) => (
                        <option key={r} value={r}>
                          Rank {r}
                        </option>
                      ))}
                    </select>
                  </label>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
