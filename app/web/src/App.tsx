import { NavLink, Route, Routes } from 'react-router'
import { BackupButton } from './components/Backup'
import { Logo } from './components/Icons'
import { LangSwitch } from './components/LangSwitch'
import { t, useLang } from './lib/i18n'
import Arsenal from './pages/Arsenal'
import ItemPage from './pages/ItemPage'
import Mastery from './pages/Mastery'
import ModsCollection from './pages/ModsCollection'
import Planets from './pages/Planets'
import Regions from './pages/Regions'

export default function App() {
  useLang() // trocar o idioma renderiza o app todo de novo
  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="Tennos Path">
          <Logo />
          <div>
            TENNOS <span>PATH</span>
          </div>
        </NavLink>
        <nav className="nav">
          <NavLink to="/" end>
            {t('Maestria', 'Mastery')}
          </NavLink>
          <NavLink to="/planets">{t('Planetas', 'Planets')}</NavLink>
          <NavLink to="/regions">{t('Regiões', 'Regions')}</NavLink>
          <NavLink to="/mods">Mods</NavLink>
          <NavLink to="/arsenal">Arsenal</NavLink>
        </nav>
        <div className="spacer" />
        <span className="source">{t('Dados oficiais da Digital Extremes', 'Official Digital Extremes data')}</span>
        <div className="tools">
          <LangSwitch />
          <BackupButton />
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Mastery />} />
          <Route path="/planets" element={<Planets />} />
          <Route path="/regions" element={<Regions />} />
          <Route path="/mods" element={<ModsCollection />} />
          <Route path="/arsenal" element={<Arsenal />} />
          <Route path="/item" element={<ItemPage />} />
          <Route path="*" element={<div className="panel empty">{t('Página não encontrada.', 'Page not found.')}</div>} />
        </Routes>
      </main>
    </div>
  )
}
