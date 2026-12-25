import { useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { api } from '../api'
import { ItemDrawer, MasteryCard } from '../components/MasteryCard'
import { Placeholder } from '../components/Icons'
import { useAsync } from '../components/ui'
import { t, useLang } from '../lib/i18n'
import { rankFromXp } from '../lib/mastery'
import { byName, displayName } from '../lib/names'
import { hasProgress, progress, useProgress } from '../lib/progress'
import { groupByPlanet, planetLabel, tallyNodes } from '../lib/starChart'
import { formatStat } from '../lib/stats'
import type { GameUpdate, MasteryCatalog, MasteryItem } from '../types'

const int = (n: number) => formatStat(n, 'int')

/** O que um jogador novo pode escolher na quest Awakening. Cada coluna da grade é uma categoria de arma. */
const STARTERS = [
  '/Lotus/Powersuits/Excalibur/Excalibur',
  '/Lotus/Powersuits/Mag/Mag',
  '/Lotus/Powersuits/Volt/Volt',
  '/Lotus/Weapons/Tenno/Rifle/Rifle',
  '/Lotus/Weapons/Tenno/Pistol/Pistol',
  '/Lotus/Weapons/Tenno/Melee/LongSword/LongSword',
  '/Lotus/Weapons/Tenno/Bows/HuntingBow',
  '/Lotus/Weapons/Tenno/ThrowingWeapons/Kunai',
  '/Lotus/Weapons/Tenno/Melee/Staff/Staff',
]
const DROP_EXAMPLE = '/Lotus/Powersuits/Volt/VoltPrime'

/** `/`: quem já marcou algo vai direto para o Arsenal. Decidido só ao abrir, para a demonstração não tirar ninguém da página. */
export function Home() {
  const [returning] = useState(() => hasProgress(progress.get()))
  return returning ? <Navigate to="/arsenal" replace /> : <Landing />
}

export default function Landing() {
  const { data } = useAsync(() => api.mastery(), [])
  const [open, setOpen] = useState<MasteryItem | null>(null)
  const p = useProgress()
  const byId = useMemo(() => new Map(data?.items.map((i) => [i.unique_name, i])), [data])
  const example = byId.get(DROP_EXAMPLE)

  return (
    <div className="landing">
      <section className="hero">
        <div className="hero-text">
          <h1>{t('Saiba o que falta para o seu próximo MR', 'Know what’s left for your next MR')}</h1>
          <p className="lead">
            {t(
              'Marque o que você já tem no Warframe. O Tennos Path mostra o que falta mestrar, quanto XP isso vale e onde cada item cai.',
              'Mark what you already own in Warframe. Tennos Path shows what is left to master, how much XP it is worth and where each item drops.',
            )}
          </p>
          <Link className="btn cta" to="/arsenal">
            {t('Começar agora', 'Start now')}
          </Link>
          <p className="muted">{t('Grátis e sem login.', 'Free, no login.')}</p>
        </div>
        {data && <Demo items={STARTERS.flatMap((id) => byId.get(id) ?? [])} catalog={data} onOpen={setOpen} />}
      </section>

      <section className="feature">
        <div>
          <h2>{t('Onde cada parte cai', 'Where each part drops')}</h2>
          <p>
            {t(
              'Missões, relíquias e inimigos com a chance de cada um, pela tabela de drops oficial. Se a relíquia saiu de circulação, o site avisa. Se o item não cai em lugar nenhum, mostra como a wiki diz para conseguir.',
              'Missions, relics and enemies with their chances, from the official drop table. If a relic is vaulted, the site tells you. If an item does not drop anywhere, it shows how the wiki says to get it.',
            )}
          </p>
        </div>
        {example && (
          <button className="panel drop-example" onClick={() => setOpen(example)}>
            {example.image ? <img src={example.image} alt="" loading="lazy" /> : <Placeholder />}
            <span>
              <b>{displayName(example)}</b>
              <span className="link">{t('Ver onde cai', 'See where it drops')}</span>
            </span>
          </button>
        )}
      </section>

      <section className="feature">
        <div>
          <h2>{t('O mapa inteiro, também no Steel Path', 'The whole star chart, Steel Path too')}</h2>
          <p>
            {t(
              'Missões e Junções também dão maestria, e dão de novo no Steel Path. Marque por planeta e veja quais ficaram para trás.',
              'Missions and Junctions give mastery too, and again on the Steel Path. Mark them by planet and see which ones you skipped.',
            )}
          </p>
          <Link className="link" to="/planets">
            {t('Abrir os planetas', 'Open the planets')}
          </Link>
        </div>
        {data && data.nodes.length > 0 && (
          <ul className="panel planet-list">
            {groupByPlanet(data.nodes).map((planet) => {
              const n = tallyNodes(planet.nodes, p.nodes)
              return (
                <li key={planet.id}>
                  <span>{planetLabel(planet.id)}</span>
                  <span className="num">
                    {n.done}/{n.total}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {data?.updates[0] && <LatestUpdate update={data.updates[0]} items={data.items} onOpen={setOpen} />}

      <section className="faq">
        <h2>{t('Antes de começar', 'Before you start')}</h2>
        <dl>
          <div>
            <dt>{t('Preciso criar conta?', 'Do I need an account?')}</dt>
            <dd>
              {t(
                'Não. O que você marca fica salvo no seu navegador. Para levar a outro computador, baixe uma cópia em Salvar progresso, no topo.',
                'No. What you mark is saved in your browser. To move it to another computer, download a copy from Save progress, at the top.',
              )}
            </dd>
          </div>
          <div>
            <dt>{t('O site lê a minha conta do jogo?', 'Does it read my game account?')}</dt>
            <dd>{t('Não. Você marca à mão o que tem, e o site nunca pede a sua senha.', 'No. You mark what you own by hand, and the site never asks for your password.')}</dd>
          </div>
          <div>
            <dt>{t('De onde vêm os dados?', 'Where does the data come from?')}</dt>
            <dd>
              {t(
                'Dos arquivos públicos e da tabela de drops da Digital Extremes. O mapa, as regiões e os itens que não caem em missões vêm da WARFRAME Wiki.',
                'From Digital Extremes’ public files and drop table. The star chart, the regions and items that do not drop in missions come from the WARFRAME Wiki.',
              )}
            </dd>
          </div>
        </dl>
        <Link className="btn cta" to="/arsenal">
          {t('Começar agora', 'Start now')}
        </Link>
      </section>

      <footer className="landing-footer">
        <p>
          {t(
            'Projeto de fã, sem vínculo com a Digital Extremes. Warframe e suas imagens pertencem à Digital Extremes.',
            'Fan project, not affiliated with Digital Extremes. Warframe and its images belong to Digital Extremes.',
          )}
        </p>
        <a className="link" href="https://github.com/suethttps/Tennopath" target="_blank" rel="noreferrer">
          {t('Código no GitHub', 'Code on GitHub')}
        </a>
      </footer>

      {open && <ItemDrawer item={open} stats={open.buildable} xp={open.mastery_xp} status={p.items[open.unique_name]} mr={p.mr} onClose={() => setOpen(null)} />}
    </div>
  )
}

type OnOpen = (item: MasteryItem) => void

/** Demonstração: são os cartões de verdade, e o que for marcado já vale como progresso. */
function Demo({ items, catalog, onOpen }: { items: MasteryItem[]; catalog: MasteryCatalog; onOpen: OnOpen }) {
  const p = useProgress()
  if (items.length === 0) return null
  const xp = catalog.items.reduce((sum, i) => (p.items[i.unique_name] === 'mastered' ? sum + i.mastery_xp : sum), 0)
  const rank = rankFromXp(xp)
  return (
    <section className="panel demo" aria-label={t('Experimente', 'Try it')}>
      <h2>{t('Quais destes você já mestrou?', 'Which of these have you mastered?')}</h2>
      <div className="demo-xp" role="status">
        <span>
          <b>{int(xp)}</b> XP · {rank.label}
        </span>
        <span className="muted">{t(`faltam ${int(rank.missing)} para o próximo`, `${int(rank.missing)} to the next`)}</span>
      </div>
      <span className="bar" aria-hidden="true">
        <i style={{ width: `${rank.progress * 100}%` }} />
      </span>
      <div className="grid-items demo-grid">
        {items.map((i) => (
          <MasteryCard key={i.unique_name} item={i} xp={i.mastery_xp} status={p.items[i.unique_name]} mr={p.mr} onOpen={() => onOpen(i)} />
        ))}
      </div>
    </section>
  )
}

function LatestUpdate({ update, items, onOpen }: { update: GameUpdate; items: MasteryItem[]; onOpen: OnOpen }) {
  const lang = useLang()
  const news = useMemo(() => items.filter((i) => i.update === update.id).sort(byName), [items, update, lang])
  if (news.length === 0) return null
  return (
    <section className="feature">
      <div>
        <h2>{t('O que cada update trouxe', 'What each update brought')}</h2>
        <p>
          {t(
            `Saiu conteúdo novo? Filtre por update ou por região e veja só o que dá maestria nele. Em ${update.name}, são ${news.length}.`,
            `New content out? Filter by update or region and see just what gives mastery there. In ${update.name}, that’s ${news.length}.`,
          )}
        </p>
        <Link className="link" to={`/updates?g=${encodeURIComponent(update.id)}`}>
          {t('Ver este update', 'See this update')}
        </Link>
      </div>
      <ul className="panel update-items">
        {news.slice(0, 8).map((i) => (
          <li key={i.unique_name}>
            <button onClick={() => onOpen(i)}>
              {i.image ? <img src={i.image} alt="" loading="lazy" /> : <Placeholder size={48} />}
              {displayName(i)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
