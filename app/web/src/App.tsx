import { useEffect, useState } from 'react'
import { api, type Health, type Warframe } from './api'

export default function App() {
  const [health, setHealth] = useState<Health | null>(null)
  const [warframes, setWarframes] = useState<Warframe[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.health(), api.warframes()])
      .then(([h, w]) => {
        setHealth(h)
        setWarframes(w)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  return (
    <main>
      <header>
        <h1>BuildsFrame</h1>
        <span className={`badge ${health ? 'ok' : error ? 'err' : ''}`}>
          API: {health ? `${health.status} v${health.version}` : error ? 'offline' : '...'}
        </span>
      </header>

      {error && <p className="error">Erro ao falar com a API: {error}</p>}

      <table>
        <thead>
          <tr>
            <th>Warframe</th>
            <th>Health</th>
            <th>Shield</th>
            <th>Armor</th>
            <th>Energy</th>
          </tr>
        </thead>
        <tbody>
          {warframes.map((w) => (
            <tr key={w.name}>
              <td>{w.name}</td>
              <td>{w.health}</td>
              <td>{w.shield}</td>
              <td>{w.armor}</td>
              <td>{w.energy}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  )
}
