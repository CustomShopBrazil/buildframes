import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../api'
import { account, useAccount, type SyncState } from '../lib/account'
import { t } from '../lib/i18n'
import { ConfirmDialog } from './ConfirmDialog'
import { Modal } from './Modal'

/** Aviso que aparece onde a conta é criada: o jogador nunca deve digitar a senha do jogo aqui. */
export function NotWarframeAccount() {
  return (
    <p className="account-note">
      {t(
        'Esta é uma conta só do Tennos Path, separada da sua conta Warframe. Nunca pedimos o login nem a senha do jogo.',
        'This is a Tennos Path account only, separate from your Warframe account. We never ask for your game login or password.',
      )}
    </p>
  )
}

function syncLabel(sync: SyncState): string {
  switch (sync) {
    case 'saving':
      return t('Sincronizando…', 'Syncing…')
    case 'saved':
      return t('Sincronizado', 'Synced')
    case 'offline':
      return t('Sem conexão: salva quando voltar', 'Offline: saves when back online')
    case 'error':
      return t('Não deu para sincronizar', 'Could not sync')
    default:
      return t('Salvando em instantes', 'Saving shortly')
  }
}

/** Botão do topo: "Entrar" ou a conta, com o estado da sincronização. */
export function AccountButton() {
  const a = useAccount()
  const [open, setOpen] = useState(false)
  if (a.status === 'loading') return null
  const signed = a.status === 'signed'
  const problem = signed && (a.sync === 'offline' || a.sync === 'error')
  return (
    <>
      <button
        className={`chip-btn account-btn${problem ? ' warn' : ''}`}
        aria-haspopup="dialog"
        title={signed ? `${a.email} · ${syncLabel(a.sync)}` : undefined}
        onClick={() => setOpen(true)}
      >
        {signed ? (
          <>
            <span className={`sync-dot ${a.sync}`} aria-hidden="true" />
            {t('Conta', 'Account')}
          </>
        ) : (
          t('Entrar', 'Sign in')
        )}
      </button>
      {open && (signed ? <AccountDialog onClose={() => setOpen(false)} /> : <LoginDialog onClose={() => setOpen(false)} />)}
    </>
  )
}

/** Pede o link mágico. */
export function LoginDialog({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSending(true)
    try {
      await account.requestLink(email)
      setSentTo(email.trim())
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0
      setError(
        status === 400
          ? t('Confira o e-mail digitado.', 'Check the email you typed.')
          : status === 429
            ? t('Muitos pedidos seguidos. Espere alguns minutos e tente de novo.', 'Too many requests. Wait a few minutes and try again.')
            : t('Não deu para mandar o e-mail agora. Tente de novo daqui a pouco.', 'Could not send the email right now. Try again in a moment.'),
      )
    } finally {
      setSending(false)
    }
  }

  if (sentTo) {
    return (
      <Modal title={t('Veja seu e-mail', 'Check your email')} onClose={onClose}>
        <p>
          {t(
            `Mandamos um link para ${sentTo}. Abra o link neste aparelho para entrar; ele vale por 15 minutos. Se não chegar, olhe o spam.`,
            `We sent a link to ${sentTo}. Open it on this device to sign in; it works for 15 minutes. If it does not arrive, check your spam folder.`,
          )}
        </p>
        <div className="actions">
          <button className="btn" data-autofocus onClick={onClose}>
            {t('Fechar', 'Close')}
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title={t('Entrar para sincronizar', 'Sign in to sync')} onClose={onClose}>
      <p>
        {t(
          'Com uma conta, o que você marca fica igual no computador, no celular e em qualquer navegador. Sem senha: mandamos um link para o seu e-mail. O que já está marcado aqui entra na conta.',
          'With an account, what you mark stays the same on your computer, phone and any browser. No password: we email you a link. What is already marked here goes into the account.',
        )}
      </p>
      <NotWarframeAccount />
      <form className="login-form" onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span>{t('Seu e-mail', 'Your email')}</span>
          <input
            type="email"
            required
            autoComplete="email"
            maxLength={254}
            value={email}
            data-autofocus
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <div role="status">{error && <p className="backup-msg error">{error}</p>}</div>
        <p className="fine-print">
          {t('Guardamos só o e-mail e o seu progresso. ', 'We only keep your email and your progress. ')}
          <Link to="/privacy" onClick={onClose}>
            {t('Privacidade', 'Privacy')}
          </Link>
        </p>
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t('Cancelar', 'Cancel')}
          </button>
          <button className="btn" disabled={sending}>
            {sending ? t('Enviando…', 'Sending…') : t('Mandar link', 'Send link')}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** Conta conectada: estado da sincronização, sair e apagar. */
function AccountDialog({ onClose }: { onClose: () => void }) {
  const a = useAccount()
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (a.status !== 'signed') return null

  const run = async (action: () => Promise<void>) => {
    setError(null)
    try {
      await action()
      onClose()
    } catch {
      setError(t('Não deu certo agora. Tente de novo.', 'That did not work. Try again.'))
    }
  }

  return (
    <Modal title={t('Sua conta', 'Your account')} onClose={onClose}>
      <p>
        {t('Conectado como ', 'Signed in as ')}
        <strong className="account-email">{a.email}</strong>.{' '}
        {t(
          'O que você marca é salvo na conta e aparece em qualquer aparelho onde você entrar.',
          'What you mark is saved to the account and shows up on any device where you sign in.',
        )}
      </p>
      <div role="status" className="sync-status">
        <span className={`sync-dot ${a.sync}`} aria-hidden="true" />
        {syncLabel(a.sync)}
        {(a.sync === 'offline' || a.sync === 'error') && (
          <button className="link" onClick={account.retry}>
            {t('Tentar de novo', 'Try again')}
          </button>
        )}
      </div>
      {error && <p className="backup-msg error">{error}</p>}
      <p className="fine-print">
        {t(
          'Sair só desconecta este navegador: o progresso continua aqui e na conta.',
          'Signing out only disconnects this browser: your progress stays here and in the account.',
        )}{' '}
        <Link to="/privacy" onClick={onClose}>
          {t('Privacidade', 'Privacy')}
        </Link>
      </p>
      <div className="actions">
        <button className="btn ghost danger" onClick={() => setAsking(true)}>
          {t('Apagar conta', 'Delete account')}
        </button>
        <button className="btn ghost" onClick={() => void run(account.signOut)}>
          {t('Sair', 'Sign out')}
        </button>
        <button className="btn" data-autofocus onClick={onClose}>
          {t('Fechar', 'Close')}
        </button>
      </div>
      {asking && (
        <ConfirmDialog
          title={t('Apagar a conta?', 'Delete your account?')}
          message={t(
            'Apaga o e-mail e o progresso guardado no servidor, e desconecta todos os aparelhos. O que está marcado neste navegador continua aqui. Não dá para desfazer.',
            'Deletes your email and the progress stored on the server, and signs out every device. What is marked in this browser stays here. This cannot be undone.',
          )}
          confirmLabel={t('Apagar conta', 'Delete account')}
          onConfirm={() => void run(account.deleteAccount)}
          onClose={() => setAsking(false)}
        />
      )}
    </Modal>
  )
}
