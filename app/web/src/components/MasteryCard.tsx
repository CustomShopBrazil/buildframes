import { Link } from 'react-router'
import { t } from '../lib/i18n'
import { displayName } from '../lib/names'
import type { ItemStatus } from '../lib/progress'
import { formatStat } from '../lib/stats'
import type { ArsenalItem } from '../types'
import { Drawer } from './Drawer'
import { DropsPanel } from './Drops'
import { Placeholder } from './Icons'
import { categoryLabel, classLabel, itemLink } from './labels'
import { StatusButtons } from './StatusButtons'
import { WikiLink } from './WikiLink'

type Shown = Omit<ArsenalItem, 'category'> & { category: string }
type Props = { item: Shown; xp: number; status: ItemStatus | undefined; mr: number | null }

const int = (n: number) => formatStat(n, 'int')

/** Cartão de um item que dá maestria. `note` é uma linha extra (região ou update). */
export function MasteryCard({ item, xp, status, mr, note, onOpen }: Props & { note?: string; onOpen: () => void }) {
  const locked = mr != null && item.mastery_req > mr
  return (
    <div
      className={['item-card', 'mastery-card', status ?? 'missing'].join(' ')}
      role="button"
      tabIndex={0}
      aria-label={`${t('Detalhes de', 'Details for')} ${displayName(item)}`}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())}
    >
      {status === 'mastered' && <span className="badge done">{t('Mestrado', 'Mastered')}</span>}
      {locked && <span className="badge lock">MR {item.mastery_req}</span>}
      <div className="thumb">{item.image ? <img src={item.image} alt="" loading="lazy" /> : <Placeholder />}</div>
      <div className="name">{displayName(item)}</div>
      <div className="meta">
        {categoryLabel(item.category)} · {int(xp)} XP
      </div>
      {note && <div className="meta note-line">{note}</div>}
      <StatusButtons uniqueName={item.unique_name} status={status} name={displayName(item)} />
      <WikiLink name={item.name_en} />
    </div>
  )
}

/** Painel com os dados do item e onde conseguir. `stats`: tem página de atributos. */
export function ItemDrawer({
  item,
  xp,
  status,
  mr,
  stats = true,
  chips = [],
  onClose,
}: Props & { stats?: boolean; chips?: string[]; onClose: () => void }) {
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
            <span className="chip">{int(xp)} {t('XP de maestria', 'mastery XP')}</span>
            <span className="chip">Rank {item.max_rank ?? (item.category === 'necramech' ? 40 : 30)}</span>
            {chips.map((c) => (
              <span key={c} className="chip">
                {c}
              </span>
            ))}
          </div>
          <StatusButtons uniqueName={item.unique_name} status={status} name={displayName(item)} />
        </div>
      </div>
      <h3>{t('Onde conseguir', 'Where to get it')}</h3>
      <DropsPanel uniqueName={item.unique_name} kind="item" />
      <div className="actions drawer-actions">
        {stats && (
          <Link className="btn ghost" to={itemLink(item.unique_name)}>
            {t('Ver atributos', 'View stats')}
          </Link>
        )}
        <WikiLink name={item.name_en} label={t('Abrir na wiki', 'Open on the wiki')} className="btn ghost" />
      </div>
    </Drawer>
  )
}
