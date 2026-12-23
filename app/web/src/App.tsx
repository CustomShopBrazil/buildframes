import { NavLink, Route, Routes } from 'react-router'
import { Logo } from './components/Icons'
import Arsenal from './pages/Arsenal'
import BuildEditor from './pages/BuildEditor'
import Builds from './pages/Builds'
import ItemPage from './pages/ItemPage'

export default function App() {
  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="BuildsFrame">
          <Logo />
          <div>
            BUILDS<span>FRAME</span>
          </div>
        </NavLink>
        <nav className="nav">
          <NavLink to="/" end>
            Arsenal
          </NavLink>
          <NavLink to="/builds">Minhas builds</NavLink>
        </nav>
        <div className="spacer" />
        <span className="source">Dados oficiais da Digital Extremes</span>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Arsenal />} />
          <Route path="/item" element={<ItemPage />} />
          <Route path="/build/new" element={<BuildEditor />} />
          <Route path="/build/:id" element={<BuildEditor />} />
          <Route path="/builds" element={<Builds />} />
          <Route path="*" element={<div className="panel empty">Página não encontrada.</div>} />
        </Routes>
      </main>
    </div>
  )
}
