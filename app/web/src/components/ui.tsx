import { useEffect, useState, type ReactNode } from 'react'

export function Loading() {
  return (
    <div className="loading" role="status" aria-label="Carregando">
      <span />
    </div>
  )
}

export function ErrorBox({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error)
  return (
    <div className="panel error" role="alert">
      Não foi possível carregar: {message}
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

export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2200)
    return () => clearTimeout(t)
  }, [message, onDone])
  return (
    <div className="toast" role="status">
      {message}
    </div>
  )
}
