import { useEffect } from 'react'
import { Link, Navigate, NavLink, Route, Routes } from 'react-router'
import { AccountButton } from './components/Account'
import { BackupButton } from './components/Backup'
import { FeedbackButton } from './components/Feedback'
import { Logo } from './components/Icons'
import { LangSwitch } from './components/LangSwitch'
import { Nav } from './components/Nav'
import { account } from './lib/account'
import { REPO_URL } from './lib/feedback'
import { t, useLang } from './lib/i18n'
import Arsenal from './pages/Arsenal'
import ItemPage from './pages/ItemPage'
import Landing, { Home } from './pages/Landing'
import MasteryGuide from './pages/MasteryGuide'
import Login from './pages/Login'
import Planets from './pages/Planets'
import Privacy from './pages/Privacy'
import Regions from './pages/Regions'

export default function App() {
  useLang() // trocar o idioma renderiza o app todo de novo
  useEffect(() => account.start(), [])
  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="Tennos Path">
          <Logo />
          <div>
            TENNOS <span>PATH</span>
          </div>
        </NavLink>
        <Nav />
        <div className="spacer" />
        <Link className="source" to="/about">
          {t('Sobre o site', 'About')}
        </Link>
        <div className="tools">
          <LangSwitch />
          <BackupButton />
          <AccountButton />
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<Landing />} />
          <Route path="/mastery" element={<MasteryGuide />} />
          <Route path="/arsenal" element={<Arsenal />} />
          <Route path="/planets" element={<Planets />} />
          <Route path="/regions" element={<Regions key="region" by="region" />} />
          <Route path="/updates" element={<Regions key="update" by="update" />} />
          {/* página que saiu do site */}
          <Route path="/mods" element={<Navigate to="/mastery" replace />} />
          <Route path="/item" element={<ItemPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="*" element={<div className="panel empty">{t('Página não encontrada.', 'Page not found.')}</div>} />
        </Routes>
      </main>
      <footer className="site-footer">
        <p>
          {t(
            'Projeto de fã, sem vínculo com a Digital Extremes. Warframe e suas imagens pertencem à Digital Extremes.',
            'Fan project, not affiliated with Digital Extremes. Warframe and its images belong to Digital Extremes.',
          )}
        </p>
        <div className="footer-links">
          <FeedbackButton />
          <Link className="link" to="/privacy">
            {t('Privacidade', 'Privacy')}
          </Link>
          <a className="link" href={REPO_URL} target="_blank" rel="noreferrer">
            {t('Código no GitHub', 'Code on GitHub')}
          </a>
        </div>
      </footer>
    </div>
  )
}
