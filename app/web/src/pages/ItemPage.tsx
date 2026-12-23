import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import { Placeholder } from '../components/Icons'
import { CATEGORY_LABEL, CLASS_LABEL, newBuildLink } from '../components/labels'
import { DamageBars, StatTable } from '../components/StatTable'
import { AsyncView, useAsync } from '../components/ui'
import { cleanText, computeStats, damageBreakdown } from '../lib/calc'
import type { Item } from '../types'

export default function ItemPage() {
  const [params] = useSearchParams()
  const u = params.get('u') ?? ''
  const item = useAsync(() => api.item(u), [u])
  const builds = useAsync(() => api.builds(u), [u])

  return (
    <AsyncView state={item}>
      {(it) => (
        <div className="item-layout">
          <aside className="side">
            <ItemHero item={it} />
            <section className="panel">
              <h3>Atributos base</h3>
              <StatTable rows={computeStats(it, [])} showBase={false} />
            </section>
          </aside>
          <div className="workbench">
            {it.kind === 'warframe' && <Abilities item={it} />}
            {it.kind === 'weapon' && (
              <section className="panel">
                <h3>Dano por tipo</h3>
                <DamageBars damage={damageBreakdown(it, [])} />
              </section>
            )}
            <section className="panel">
              <h3>Builds salvas</h3>
              <AsyncView state={builds}>
                {(list) =>
                  list.length === 0 ? (
                    <p className="muted">Nenhuma build ainda para {it.name}.</p>
                  ) : (
                    <ul className="build-links">
                      {list.map((b) => (
                        <li key={b.id}>
                          <Link to={`/build/${b.id}`}>{b.name}</Link>
                        </li>
                      ))}
                    </ul>
                  )
                }
              </AsyncView>
            </section>
          </div>
        </div>
      )}
    </AsyncView>
  )
}

function ItemHero({ item }: { item: Item }) {
  const cls = item.stats.weapon_class as string | undefined
  return (
    <section className="panel item-info">
      <div className="item-art">{item.image ? <img src={item.image} alt={item.name} /> : <Placeholder size={120} />}</div>
      <div className="kicker">{CATEGORY_LABEL[item.category]}</div>
      <h1 className="item-name">{item.name}</h1>
      <div className="chips">
        <span className="chip">Maestria {item.mastery_req}</span>
        {cls && <span className="chip">{CLASS_LABEL[cls] ?? cls}</span>}
        {item.stats.trigger ? <span className="chip">Gatilho: {String(item.stats.trigger)}</span> : null}
        {item.stats.disposition ? <span className="chip">Disposição de riven: {String(item.stats.disposition)}</span> : null}
      </div>
      {item.description && <p className="muted">{cleanText(item.description)}</p>}
      <Link className="btn" to={newBuildLink(item.unique_name)}>
        Montar build
      </Link>
    </section>
  )
}

function Abilities({ item }: { item: Item }) {
  return (
    <section className="panel">
      <h3>Habilidades</h3>
      <div className="abilities">
        {item.passive && (
          <div className="ability">
            <span className="n">
              <b>P</b>
            </span>
            <div>
              <strong>Passiva</strong>
              <p>{cleanText(item.passive)}</p>
            </div>
          </div>
        )}
        {item.abilities.map((a, i) => (
          <div className="ability" key={a.unique_name}>
            <span className="n">
              <b>{i + 1}</b>
            </span>
            <div>
              <strong>{a.name}</strong>
              <p>{cleanText(a.description)}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
