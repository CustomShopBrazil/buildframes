import { useRef, useState } from 'react'
import { useAccount } from '../lib/account'
import { t } from '../lib/i18n'
import { progress } from '../lib/progress'
import { LoginDialog } from './Account'
import { ConfirmDialog } from './ConfirmDialog'
import { TrayIcon } from './Icons'
import { Modal } from './Modal'

function download() {
  const blob = new Blob([progress.exportJson()], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `tennospath-${t('progresso', 'progress')}-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

/** Botão do topo: abre a explicação de como o progresso é salvo, com baixar e importar. */
export function BackupButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="chip-btn save-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <TrayIcon />
        {t('Salvar progresso', 'Save progress')}
      </button>
      {open && <BackupDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function BackupDialog({ onClose }: { onClose: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [login, setLogin] = useState(false)
  const signed = useAccount().status === 'signed'

  const load = async (f: File) => {
    try {
      const p = progress.importJson(await f.text())
      const items = Object.keys(p.items).length
      const missions = Object.keys(p.nodes).length + Object.keys(p.steel).length
      setMessage({ text: t(`Progresso recuperado: ${items} itens e ${missions} missões.`, `Progress restored: ${items} items and ${missions} missions.`) })
    } catch {
      setMessage({
        text: t('Arquivo inválido: use um arquivo baixado do Tennos Path.', 'Invalid file: use one downloaded from Tennos Path.'),
        error: true,
      })
    }
  }

  return (
    <Modal title={t('Salvar seu progresso', 'Save your progress')} onClose={onClose}>
      <p>
        {signed
          ? t(
              'O que você marca fica salvo na sua conta e aparece em qualquer aparelho onde você entrar. Se quiser, guarde também uma cópia.',
              'What you mark is saved to your account and shows up on any device where you sign in. You can also keep a copy.',
            )
          : progress.isPersisted()
          ? t(
              'O que você marca já fica salvo sozinho, mas só neste navegador. Se você limpar os dados do site ou trocar de computador, perde tudo. Para não perder, guarde uma cópia.',
              'What you mark is already saved automatically, but only in this browser. If you clear the site data or switch computers, you lose it all. Keep a copy to be safe.',
            )
          : t(
              'Seu navegador não deixou salvar (modo privado?). O que você marcou some ao fechar a aba. Para não perder, guarde uma cópia.',
              'Your browser blocked saving (private mode?). What you marked is lost when you close the tab. Keep a copy to be safe.',
            )}
      </p>
      <section className="backup-step">
        <div>
          <h3>{t('Guardar uma cópia', 'Keep a copy')}</h3>
          <p>{t('Baixa um arquivo com tudo o que você marcou.', 'Downloads a file with everything you marked.')}</p>
        </div>
        <button
          className="btn"
          data-autofocus
          onClick={() => {
            download()
            setMessage({ text: t('Cópia baixada. Guarde o arquivo num lugar seguro.', 'Copy downloaded. Keep the file somewhere safe.') })
          }}
        >
          <TrayIcon />
          {t('Baixar', 'Download')}
        </button>
      </section>
      <section className="backup-step">
        <div>
          <h3>{t('Recuperar uma cópia', 'Restore a copy')}</h3>
          <p>
            {t(
              'Escolha o arquivo que você baixou. Ele substitui o que está marcado agora.',
              'Choose the file you downloaded. It replaces what is marked now.',
            )}
          </p>
        </div>
        <button className="btn ghost" onClick={() => file.current?.click()}>
          <TrayIcon up />
          {t('Importar', 'Import')}
        </button>
      </section>
      {!signed && (
        <section className="backup-step">
          <div>
            <h3>{t('Usar em vários aparelhos', 'Use on several devices')}</h3>
            <p>{t('Entre com seu e-mail para o progresso ficar igual em todos.', 'Sign in with your email to keep your progress the same everywhere.')}</p>
          </div>
          <button className="btn ghost" onClick={() => setLogin(true)}>
            {t('Entrar', 'Sign in')}
          </button>
        </section>
      )}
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
      {/* o role="status" já existe antes da mensagem, para o leitor de tela anunciá-la */}
      <div role="status">{message && <p className={message.error ? 'backup-msg error' : 'backup-msg'}>{message.text}</p>}</div>
      <div className="actions">
        <button className="btn ghost" onClick={onClose}>
          {t('Fechar', 'Close')}
        </button>
      </div>
      {login && <LoginDialog onClose={() => setLogin(false)} />}
    </Modal>
  )
}

/** Painel da Maestria: onde o progresso fica salvo, baixar uma cópia e apagar tudo. */
export function ProgressPanel() {
  const [asking, setAsking] = useState(false)
  const signed = useAccount().status === 'signed'
  return (
    <section className="panel progress-panel" aria-label={t('Seu progresso', 'Your progress')}>
      <h3>{t('Seu progresso', 'Your progress')}</h3>
      <p className="muted">
        {signed
          ? t('Fica salvo na sua conta e neste navegador.', 'Saved to your account and in this browser.')
          : progress.isPersisted()
          ? t('Fica salvo só neste navegador. Limpar os dados do site apaga tudo: baixe uma cópia para não perder.', 'Saved only in this browser. Clearing the site data erases everything: download a copy so you don’t lose it.')
          : t('O navegador não deixou salvar (modo privado?). Tudo some ao fechar a aba: baixe uma cópia antes.', 'The browser blocked saving (private mode?). Everything is lost when you close the tab: download a copy first.')}
      </p>
      <div className="actions">
        <button className="btn" onClick={download}>
          <TrayIcon />
          {t('Baixar cópia', 'Download copy')}
        </button>
        <button className="btn ghost danger" onClick={() => setAsking(true)}>
          {t('Apagar', 'Erase')}
        </button>
      </div>
      {asking && (
        <ConfirmDialog
          title={t('Apagar o progresso?', 'Erase your progress?')}
          message={t(
            signed
              ? 'Some tudo que você marcou, neste navegador e na sua conta: itens, mapa e Intrínsecos. Não dá para desfazer. Baixe uma cópia antes se quiser guardar.'
              : 'Some tudo que você marcou neste navegador: itens, mapa e Intrínsecos. Não dá para desfazer. Baixe uma cópia antes se quiser guardar.',
            signed
              ? 'Everything you marked goes away, in this browser and in your account: items, star chart and intrinsics. This cannot be undone. Download a copy first if you want to keep it.'
              : 'Everything you marked in this browser goes away: items, star chart and intrinsics. This cannot be undone. Download a copy first if you want to keep it.',
          )}
          confirmLabel={t('Apagar tudo', 'Erase all')}
          onConfirm={() => progress.reset()}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  )
}
