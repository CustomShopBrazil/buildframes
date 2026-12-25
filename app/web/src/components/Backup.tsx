import { useRef, useState } from 'react'
import { t } from '../lib/i18n'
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
    a.download = `tennospath-${t('progresso', 'progress')}-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const load = async (f: File) => {
    try {
      const p = progress.importJson(await f.text())
      const items = Object.keys(p.items).length
      const mods = Object.keys(p.mods).length
      setMessage(t(`Importado: ${items} itens e ${mods} mods.`, `Imported: ${items} items and ${mods} mods.`))
    } catch {
      setMessage(t('Arquivo inválido: use um arquivo exportado pelo Tennos Path.', 'Invalid file: use one exported by Tennos Path.'))
    }
  }

  return (
    <div className="backup">
      <p className="muted">
        {progress.isPersisted()
          ? t('Salvo só neste navegador, sem login. Limpar os dados do site apaga o progresso: exporte para guardar uma cópia.', 'Saved only in this browser, no login. Clearing site data erases your progress: export it to keep a copy.')
          : t('O navegador não deixou salvar (modo privado?). O progresso some ao fechar a aba: exporte antes.', 'The browser blocked saving (private mode?). Your progress is lost when you close the tab: export it first.')}
      </p>
      <div className="actions">
        <button className="btn ghost" onClick={download}>
          {t('Exportar', 'Export')}
        </button>
        <button className="btn ghost" onClick={() => file.current?.click()}>
          {t('Importar', 'Import')}
        </button>
        <button
          className="btn ghost danger"
          onClick={() => {
            if (window.confirm(t('Apagar todo o progresso salvo neste navegador?', 'Erase all progress saved in this browser?'))) {
              progress.reset()
              setMessage(t('Progresso apagado.', 'Progress erased.'))
            }
          }}
        >
          {t('Apagar', 'Erase')}
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label={t('Arquivo de progresso', 'Progress file')}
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
