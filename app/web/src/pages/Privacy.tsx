import { REPO_URL } from '../lib/feedback'
import { t } from '../lib/i18n'

/** `/privacy`: o que o site guarda, para quê e como apagar. */
export default function Privacy() {
  return (
    <article className="panel privacy">
      <h1>{t('Privacidade', 'Privacy')}</h1>
      <p>
        {t(
          'O Tennos Path funciona sem conta: o que você marca fica só no seu navegador. A conta é opcional e serve apenas para ver o mesmo progresso em mais de um aparelho.',
          'Tennos Path works without an account: what you mark stays in your browser only. The account is optional and only lets you see the same progress on more than one device.',
        )}
      </p>
      <h2>{t('O que guardamos com uma conta', 'What we keep with an account')}</h2>
      <ul>
        <li>{t('Seu e-mail, para mandar o link de entrada.', 'Your email, to send you the sign-in link.')}</li>
        <li>
          {t(
            'Seu progresso: os itens, mods, missões e Intrínsecos que você marcou, e o MR que você informou.',
            'Your progress: the items, mods, missions and intrinsics you marked, and the MR you entered.',
          )}
        </li>
        <li>
          {t(
            'Um cookie de sessão para manter você conectado, e o endereço IP de cada pedido de link, apagado em até um dia, para evitar abuso.',
            'A session cookie to keep you signed in, and the IP address of each link request, deleted within a day, to prevent abuse.',
          )}
        </li>
      </ul>
      <p>
        {t(
          'Não pedimos nem guardamos o login ou a senha da sua conta Warframe. Não vendemos nem compartilhamos seus dados; o e-mail só passa pelo serviço que entrega a mensagem.',
          'We never ask for or keep your Warframe account login or password. We do not sell or share your data; your email only goes through the service that delivers the message.',
        )}
      </p>
      <h2>{t('Apagar seus dados', 'Deleting your data')}</h2>
      <p>
        {t(
          'Em “Conta” → “Apagar conta”, o e-mail, o progresso guardado e as sessões são apagados na hora. Para levar uma cópia do progresso, use “Salvar progresso” → “Baixar”.',
          'In “Account” → “Delete account”, your email, the stored progress and the sessions are deleted right away. To keep a copy of your progress, use “Save progress” → “Download”.',
        )}
      </p>
      <p>
        {t('Dúvidas: abra uma issue no ', 'Questions: open an issue on ')}
        <a className="link" href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer">
          GitHub
        </a>
        .
      </p>
    </article>
  )
}
