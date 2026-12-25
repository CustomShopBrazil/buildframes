import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { useAsync } from '../components/ui'
import { t } from '../lib/i18n'
import { useProgress } from '../lib/progress'
import { INTRINSIC_XP, tallyIntrinsics, tallyNodes } from '../lib/starChart'
import { formatStat } from '../lib/stats'

const int = (n: number) => formatStat(n, 'int')

/** `/mastery`: de onde vem a maestria e em que parte do site marcar cada coisa. */
export default function MasteryGuide() {
  const { data } = useAsync(() => api.mastery(), [])
  const p = useProgress()
  const mastered = data?.items.filter((i) => p.items[i.unique_name] === 'mastered').length
  const normal = data && tallyNodes(data.nodes, p.nodes)
  const steel = data && tallyNodes(data.nodes, p.steel)
  const intrinsics = tallyIntrinsics(p.intrinsics)

  return (
    <div className="guide">
      <div className="page-head">
        <div>
          <h1>{t('Como ganhar maestria', 'How to earn mastery')}</h1>
          <p>
            {t(
              'Quase tudo que você sobe de rank ou completa pela primeira vez dá XP de maestria, e esse XP sobe o seu MR. Veja o que conta e onde marcar aqui no site.',
              'Almost everything you rank up or complete for the first time gives mastery XP, and that XP raises your MR. Here is what counts and where to mark it on this site.',
            )}
          </p>
        </div>
      </div>

      <Place
        to="/arsenal"
        name="Arsenal"
        about={t('Equipamentos: cada rank que você sobe pela primeira vez conta.', 'Gear: every rank you gain for the first time counts.')}
        done={data && t(`${mastered} de ${data.items.length} itens mestrados`, `${mastered} of ${data.items.length} items mastered`)}
        action={t('Abrir o Arsenal', 'Open the Arsenal')}
      >
        <Source name={t('Warframes, companheiros, Archwings, K-Drives e Plexus', 'Warframes, companions, Archwings, K-Drives and the Plexus')} xp={6000}>
          {t('200 por rank, até o 30.', '200 per rank, up to 30.')}
        </Source>
        <Source name={t('Armas', 'Weapons')} xp={3000}>
          {t(
            '100 por rank, até o 30. Inclui Kitguns, Zaws, Amps, armas robóticas e de Archwing.',
            '100 per rank, up to 30. Includes Kitguns, Zaws, Amps, robotic and Archwing weapons.',
          )}
        </Source>
        <Source name={t('Armas Kuva, Tenet, Coda e a Paracesis', 'Kuva, Tenet and Coda weapons, and the Paracesis')} xp={4000}>
          {t('Vão até o rank 40, com 5 Formas.', 'They go up to rank 40, with 5 Forma.')}
        </Source>
        <Source name="Necramechs" xp={8000}>
          {t('200 por rank, até o 40, com 5 Formas.', '200 per rank, up to 40, with 5 Forma.')}
        </Source>
      </Place>

      <Place
        to="/planets"
        name={t('Planetas', 'Planets')}
        about={t('O mapa estelar e os Intrínsecos.', 'The star chart and intrinsics.')}
        done={
          normal &&
          steel &&
          t(
            `${normal.done + steel.done} de ${normal.total + steel.total} missões · ${intrinsics.done} de ${intrinsics.total} ranks de Intrínsecos`,
            `${normal.done + steel.done} of ${normal.total + steel.total} missions · ${intrinsics.done} of ${intrinsics.total} intrinsic ranks`,
          )
        }
        action={t('Abrir os Planetas', 'Open Planets')}
      >
        <Source name={t('Missões', 'Missions')} xp={t('varia', 'varies')}>
          {t('Na primeira vez que você completa cada uma.', 'The first time you complete each one.')}
        </Source>
        <Source name={t('Junções', 'Junctions')} xp={1000}>
          {t('Na primeira vitória contra o espectro.', 'On your first win against the specter.')}
        </Source>
        <Source name="Steel Path" xp={t('de novo', 'again')}>
          {t('As mesmas missões e Junções contam outra vez.', 'The same missions and Junctions count once more.')}
        </Source>
        <Source name={t('Intrínsecos', 'Intrinsics')} xp={INTRINSIC_XP}>
          {t('Por rank, no Railjack e no Drifter.', 'Per rank, for Railjack and Drifter.')}
        </Source>
      </Place>

      <Place
        to="/regions"
        name={t('Por região', 'By region')}
        about={t(
          'Os mesmos itens do Arsenal, separados por onde você consegue cada um. Use para decidir onde jogar: marcar aqui ou lá dá no mesmo.',
          'The same items as the Arsenal, split by where you get each one. Use it to decide where to play: marking here or there is the same.',
        )}
        action={t('Abrir Por região', 'Open By region')}
      />

      <section className="guide-notes">
        <h2>{t('Bom saber', 'Good to know')}</h2>
        <ul>
          <li>{t('Cada item conta uma vez só. Vender e refazer, ou usar Forma para voltar ao rank 0, não dá XP de novo.', 'Each item counts only once. Selling and rebuilding it, or using Forma to go back to rank 0, gives no XP again.')}</li>
          <li>{t('Variantes contam em separado: Braton, MK1-Braton, Braton Vandal e Braton Prime são quatro itens.', 'Variants count separately: Braton, MK1-Braton, Braton Vandal and Braton Prime are four items.')}</li>
          <li>{t('Kitguns, Zaws, Amps, MOAs, Predasites e Vulpaphylas só dão maestria depois de dourados: suba até o 30, doure no vendedor e suba de novo.', 'Kitguns, Zaws, Amps, MOAs, Predasites and Vulpaphylas only give mastery once gilded: rank to 30, gild at the vendor and rank up again.')}</li>
          <li>{t('Juntar o XP não basta: cada MR pede um teste. Depois de passar, o próximo só abre em 23 horas.', 'XP alone is not enough: each MR requires a test. After passing, the next one opens in 23 hours.')}</li>
        </ul>
        <p className="note">
          {t('Resumo feito a partir da página ', 'Summary based on the page ')}
          <a href="https://wiki.warframe.com/w/Mastery_Rank" target="_blank" rel="noopener noreferrer">
            Mastery Rank
          </a>
          {t(', da WARFRAME Wiki (', ', from the WARFRAME Wiki (')}
          <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" target="_blank" rel="noopener noreferrer license">
            CC BY-NC-SA 3.0
          </a>
          ).
        </p>
      </section>
    </div>
  )
}

type PlaceProps = { to: string; name: string; about: string; done?: string; action: string; children?: ReactNode }

function Place({ to, name, about, done, action, children }: PlaceProps) {
  return (
    <section className="panel place" aria-label={name}>
      <div className="place-head">
        <h2>{name}</h2>
        <p>{about}</p>
        {done && <p className="place-done">{done}</p>}
        <Link className="btn" to={to}>
          {action}
        </Link>
      </div>
      {children && <ul className="sources">{children}</ul>}
    </section>
  )
}

function Source({ name, xp, children }: { name: string; xp: number | string; children: ReactNode }) {
  return (
    <li>
      <div>
        <b>{name}</b>
        <span>{children}</span>
      </div>
      <span className="source-xp">{typeof xp === 'number' ? `${int(xp)} XP` : xp}</span>
    </li>
  )
}
