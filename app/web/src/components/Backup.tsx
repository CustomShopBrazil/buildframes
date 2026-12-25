import { useRef, useState } from 'react'
import { t } from '../lib/i18n'
import { progress } from '../lib/progress'
import { ConfirmDialog } from './ConfirmDialog'

/** Exportar / importar / apagar o progresso salvo no navegador. */
export function Backup() {
  const file = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)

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
          onClick={() => setAsking(true)}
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
      {asking && (
        <ConfirmDialog
          title={t('Apagar o progresso?', 'Erase your progress?')}
          message={t(
            'Some tudo que você marcou neste navegador: itens, mods, mapa e Intrínsecos. Não dá para desfazer. Exporte antes se quiser guardar uma cópia.',
            'Everything you marked in this browser goes away: items, mods, star chart and intrinsics. This cannot be undone. Export first if you want a copy.',
          )}
          confirmLabel={t('Apagar tudo', 'Erase all')}
          onConfirm={() => {
            progress.reset()
            setMessage(t('Progresso apagado.', 'Progress erased.'))
          }}
          onClose={() => setAsking(false)}
        />
      )}
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
    </div>
  )
}
