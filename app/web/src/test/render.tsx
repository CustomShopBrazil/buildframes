import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import App from '../App'

/** Renderiza o app inteiro numa rota. */
export function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}
