import { useSearchParams } from 'react-router'
import { api } from '../api'
import { DropsPanel } from '../components/Drops'
import { Placeholder } from '../components/Icons'
import { categoryLabel, classLabel } from '../components/labels'
import { DamageBars, StatTable } from '../components/StatTable'
import { StatusButtons } from '../components/StatusButtons'
import { AsyncView, useAsync } from '../components/ui'
import { WikiLink } from '../components/WikiLink'
import { t, useLang } from '../lib/i18n'
import { displayName } from '../lib/names'
import { baseStats, cleanText, damageBreakdown, formatStat } from '../lib/stats'
import { itemXp } from '../lib/mastery'
import type { Item } from '../types'

export default function ItemPage() {
  const [params] = useSearchParams()
  const u = params.get('u') ?? ''
  const lang = useLang()
  const item = useAsync(() => api.item(u), [u, lang])

  return (
    <AsyncView state={item}>
      {(it) => (
        <div className="item-layout">
          <aside className="side">
            <ItemHero item={it} />
            <section className="panel">
              <h3>{t('Atributos base', 'Base stats')}</h3>
              <StatTable rows={baseStats(it)} />
            </section>
          </aside>
          <div className="workbench">
            <section className="panel">
              <h3>{t('Onde conseguir', 'Where to get it')}</h3>
              <DropsPanel uniqueName={it.unique_name} kind="item" />
            </section>
            {it.kind === 'warframe' && <Abilities item={it} />}
            {it.kind === 'weapon' && (
              <section className="panel">
                <h3>{t('Dano por tipo', 'Damage by type')}</h3>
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
  // the parts only come with the mastery list; without it, Owned works as for an item with none
  const { data } = useAsync(() => api.mastery(), [])
  const parts = data?.items.find((i) => i.unique_name === item.unique_name)?.parts
  const maxRank = typeof item.stats.max_rank === 'number' ? item.stats.max_rank : 30
  return (
    <section className="panel item-info">
      <div className="item-art">{item.image ? <img src={item.image} alt={displayName(item)} /> : <Placeholder size={120} />}</div>
      <div className="kicker">{categoryLabel(item.category)}</div>
      <h1 className="item-name">{displayName(item)}</h1>
      <div className="chips">
        <span className="chip">{t('Maestria', 'Mastery')} {item.mastery_req}</span>
        <span className="chip">{formatStat(itemXp({ category: item.category, max_rank: maxRank }), 'int')} {t('XP de maestria', 'mastery XP')}</span>
        {cls && <span className="chip">{classLabel(cls)}</span>}
        {item.stats.trigger ? <span className="chip">{t('Gatilho:', 'Trigger:')} {String(item.stats.trigger)}</span> : null}
        {item.stats.disposition ? <span className="chip">{t('Disposição de riven:', 'Riven disposition:')} {String(item.stats.disposition)}</span> : null}
      </div>
      {item.description && <p className="muted">{cleanText(item.description)}</p>}
      <StatusButtons item={{ ...item, parts }} />
      <WikiLink name={item.name_en} label={t('Ver na wiki oficial', 'View on the official wiki')} className="btn" />
    </section>
  )
}

function Abilities({ item }: { item: Item }) {
  return (
    <section className="panel">
      <h3>{t('Habilidades', 'Abilities')}</h3>
      <div className="abilities">
        {item.passive && (
          <div className="ability">
            <span className="n">
              <b>P</b>
            </span>
            <div>
              <strong>{t('Passiva', 'Passive')}</strong>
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
