import { useEffect, useState, type ReactNode } from 'react'
import { ApiError } from '../api'
import { t } from '../lib/i18n'

export function Loading() {
  return (
    <div className="loading" role="status" aria-label={t('Carregando', 'Loading')}>
      <span />
    </div>
  )
}

/** As mensagens do back são em português: em inglês, usa uma pelo status. */
function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (!(error instanceof ApiError)) return message
  if (error.status === 404) return t(message, 'not found')
  if (error.status === 502) return t(message, 'game data is unavailable right now')
  return t(message, `error ${error.status}`)
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <div className="panel error" role="alert">
      {t('Não foi possível carregar:', 'Could not load:')} {errorMessage(error)}
    </div>
  )
}

export type Async<T> = { data: T | undefined; error: unknown; loading: boolean; reload: () => void }

/** Carrega dados assíncronos e refaz quando as dependências mudam. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]): Async<T> {
  const [state, setState] = useState<{ data?: T; error?: unknown; loading: boolean }>({ loading: true })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true, error: undefined }))
    load().then(
      (data) => alive && setState({ data, loading: false }),
      (error: unknown) => alive && setState({ error, loading: false }),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { data: state.data, error: state.error, loading: state.loading, reload: () => setTick((t) => t + 1) }
}

/** Renderiza carregando / erro / conteúdo. */
export function AsyncView<T>({ state, children }: { state: Async<T>; children: (data: T) => ReactNode }) {
  if (state.error) return <ErrorBox error={state.error} />
  if (state.data === undefined) return <Loading />
  return <>{children(state.data)}</>
}
