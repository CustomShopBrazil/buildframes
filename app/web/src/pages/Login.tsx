import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { LoginDialog } from '../components/Account'
import { account } from '../lib/account'
import { t } from '../lib/i18n'

type Step = { at: 'ready' } | { at: 'checking' } | { at: 'done'; email: string } | { at: 'failed' }

/**
 * `/login?token=...`: aonde o link do e-mail leva. Só entra com um clique, porque
 * antivírus de e-mail abrem os links sozinhos e gastariam o token.
 */
export default function Login() {
  const [params] = useSearchParams()
  const [token] = useState(() => params.get('token') ?? '')
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>(token ? { at: 'ready' } : { at: 'failed' })
  const [asking, setAsking] = useState(false)

  // tira o token do endereço: não fica no histórico nem vai junto em links
  useEffect(() => {
    if (params.has('token')) navigate('/login', { replace: true })
  }, [params, navigate])

  const enter = async () => {
    setStep({ at: 'checking' })
    try {
      setStep({ at: 'done', email: await account.verify(token) })
    } catch {
      setStep({ at: 'failed' })
    }
  }

  return (
    <section className="panel login-page">
      {step.at === 'done' ? (
        <>
          <h1>{t('Pronto, você entrou', 'You are signed in')}</h1>
          <p>
            {t(
              `Conectado como ${step.email}. O que estava marcado neste navegador foi juntado com a conta e agora aparece em todos os seus aparelhos.`,
              `Signed in as ${step.email}. What was marked in this browser was merged into the account and now shows up on all your devices.`,
            )}
          </p>
          <Link className="btn" to="/arsenal">
            {t('Ver meu progresso', 'See my progress')}
          </Link>
        </>
      ) : step.at === 'failed' ? (
        <>
          <h1>{t('Esse link não vale mais', 'This link no longer works')}</h1>
          <p>
            {t(
              'O link do e-mail vale por 15 minutos e só uma vez. Peça outro para entrar.',
              'The email link works once, for 15 minutes. Ask for another one to sign in.',
            )}
          </p>
          <button className="btn" onClick={() => setAsking(true)}>
            {t('Pedir outro link', 'Get a new link')}
          </button>
        </>
      ) : (
        <>
          <h1>{t('Entrar no Tennos Path', 'Sign in to Tennos Path')}</h1>
          <p>
            {t(
              'Clique para entrar neste navegador. O que já está marcado aqui entra na sua conta.',
              'Click to sign in on this browser. What is already marked here goes into your account.',
            )}
          </p>
          <button className="btn" disabled={step.at === 'checking'} onClick={() => void enter()}>
            {step.at === 'checking' ? t('Entrando…', 'Signing in…') : t('Entrar', 'Sign in')}
          </button>
        </>
      )}
      {asking && <LoginDialog onClose={() => setAsking(false)} />}
    </section>
  )
}
