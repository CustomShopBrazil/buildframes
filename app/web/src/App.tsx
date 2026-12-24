import { NavLink, Route, Routes } from 'react-router'
import { Logo } from './components/Icons'
import Arsenal from './pages/Arsenal'
import ItemPage from './pages/ItemPage'
import Mastery from './pages/Mastery'
import ModsCollection from './pages/ModsCollection'

export default function App() {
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
            Maestria
          </NavLink>
          <NavLink to="/mods">Mods</NavLink>
          <NavLink to="/arsenal">Arsenal</NavLink>
        </nav>
        <div className="spacer" />
        <span className="source">Dados oficiais da Digital Extremes</span>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Mastery />} />
          <Route path="/mods" element={<ModsCollection />} />
          <Route path="/arsenal" element={<Arsenal />} />
          <Route path="/item" element={<ItemPage />} />
          <Route path="*" element={<div className="panel empty">Página não encontrada.</div>} />
        </Routes>
      </main>
    </div>
  )
}
