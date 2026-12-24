import { useRef, useState } from 'react'
import { progress } from '../lib/progress'

/** Exportar / importar / apagar o progresso salvo no navegador. */
export function Backup() {
  const file = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string | null>(null)

  const download = () => {
    const blob = new Blob([progress.exportJson()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `tennospath-progresso-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const load = async (f: File) => {
    try {
      const p = progress.importJson(await f.text())
      setMessage(`Importado: ${Object.keys(p.items).length} itens e ${Object.keys(p.mods).length} mods.`)
    } catch {
      setMessage('Arquivo inválido: use um arquivo exportado pelo Tennos Path.')
    }
  }

  return (
    <div className="backup">
      <p className="muted">
        {progress.isPersisted()
          ? 'Salvo só neste navegador, sem login. Limpar os dados do site apaga o progresso: exporte para guardar uma cópia.'
          : 'O navegador não deixou salvar (modo privado?). O progresso some ao fechar a aba: exporte antes.'}
      </p>
      <div className="actions">
        <button className="btn ghost" onClick={download}>
          Exportar
        </button>
        <button className="btn ghost" onClick={() => file.current?.click()}>
          Importar
        </button>
        <button
          className="btn ghost danger"
          onClick={() => {
            if (window.confirm('Apagar todo o progresso salvo neste navegador?')) {
              progress.reset()
              setMessage('Progresso apagado.')
            }
          }}
        >
          Apagar
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Arquivo de progresso"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void load(f)
            e.target.value = ''
          }}
        />
      </div>
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
    </div>
  )
}
