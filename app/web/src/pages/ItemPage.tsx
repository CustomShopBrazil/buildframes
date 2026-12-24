import { useSearchParams } from 'react-router'
import { api } from '../api'
import { DropsPanel } from '../components/Drops'
import { Placeholder } from '../components/Icons'
import { CATEGORY_LABEL, CLASS_LABEL } from '../components/labels'
import { DamageBars, StatTable } from '../components/StatTable'
import { StatusButtons } from '../components/StatusButtons'
import { AsyncView, useAsync } from '../components/ui'
import { WikiLink } from '../components/WikiLink'
import { baseStats, cleanText, damageBreakdown, formatStat } from '../lib/stats'
import { itemXp } from '../lib/mastery'
import { useProgress } from '../lib/progress'
import type { Item } from '../types'

export default function ItemPage() {
  const [params] = useSearchParams()
  const u = params.get('u') ?? ''
  const item = useAsync(() => api.item(u), [u])

  return (
    <AsyncView state={item}>
      {(it) => (
        <div className="item-layout">
          <aside className="side">
            <ItemHero item={it} />
            <section className="panel">
              <h3>Atributos base</h3>
              <StatTable rows={baseStats(it)} />
            </section>
          </aside>
          <div className="workbench">
            <section className="panel">
              <h3>Onde conseguir</h3>
              <DropsPanel uniqueName={it.unique_name} kind="item" />
            </section>
            {it.kind === 'warframe' && <Abilities item={it} />}
            {it.kind === 'weapon' && (
              <section className="panel">
                <h3>Dano por tipo</h3>
                <DamageBars damage={damageBreakdown(it)} />
              </section>
            )}
          </div>
        </div>
      )}
    </AsyncView>
  )
}

function ItemHero({ item }: { item: Item }) {
  const cls = item.stats.weapon_class as string | undefined
  const p = useProgress()
  const maxRank = typeof item.stats.max_rank === 'number' ? item.stats.max_rank : 30
  return (
    <section className="panel item-info">
      <div className="item-art">{item.image ? <img src={item.image} alt={item.name} /> : <Placeholder size={120} />}</div>
      <div className="kicker">{CATEGORY_LABEL[item.category]}</div>
      <h1 className="item-name">{item.name}</h1>
      <div className="chips">
        <span className="chip">Maestria {item.mastery_req}</span>
        <span className="chip">{formatStat(itemXp({ category: item.category, max_rank: maxRank }), 'int')} XP de maestria</span>
        {cls && <span className="chip">{CLASS_LABEL[cls] ?? cls}</span>}
        {item.stats.trigger ? <span className="chip">Gatilho: {String(item.stats.trigger)}</span> : null}
        {item.stats.disposition ? <span className="chip">Disposição de riven: {String(item.stats.disposition)}</span> : null}
      </div>
      {item.description && <p className="muted">{cleanText(item.description)}</p>}
      <StatusButtons uniqueName={item.unique_name} status={p.items[item.unique_name]} name={item.name} />
      <WikiLink name={item.name_en} label="Ver na wiki oficial" className="btn" />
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
