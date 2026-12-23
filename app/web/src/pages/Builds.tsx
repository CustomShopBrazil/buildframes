import { Link } from 'react-router'
import { api } from '../api'
import { CATEGORY_LABEL } from '../components/labels'
import { AsyncView, useAsync } from '../components/ui'

export default function Builds() {
  const builds = useAsync(() => api.builds(), [])
  const items = useAsync(() => api.arsenal(), [])
  const image = (u: string) => items.data?.find((i) => i.unique_name === u)?.image ?? null

  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">Minhas builds</div>
          <h1>Builds salvas</h1>
        </div>
        <Link className="btn ghost" to="/">
          Nova build
        </Link>
      </div>
      <AsyncView state={builds}>
        {(list) =>
          list.length === 0 ? (
            <div className="panel empty">
              Nenhuma build salva. Escolha um item no <Link to="/" style={{ color: 'var(--gold)' }}>Arsenal</Link> para
              começar.
            </div>
          ) : (
            <div className="build-list">
              {list.map((b) => (
                <div className="panel build-card" key={b.id}>
                  {image(b.item_unique_name) ? <img src={image(b.item_unique_name)!} alt="" /> : <span />}
                  <div>
                    <strong>{b.name}</strong>
                    <small>
                      {b.item_name} · {CATEGORY_LABEL[b.item_category] ?? b.item_category} · atualizada em{' '}
                      {new Date(b.updated_at).toLocaleDateString('pt-BR')}
                    </small>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Link className="btn" to={`/build/${b.id}`}>
                      Abrir
                    </Link>
                    <button
                      className="btn ghost danger"
                      aria-label={`Excluir ${b.name}`}
                      onClick={async () => {
                        if (!confirm(`Excluir a build "${b.name}"?`)) return
                        await api.deleteBuild(b.id)
                        builds.reload()
                      }}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        }
      </AsyncView>
    </>
  )
}
