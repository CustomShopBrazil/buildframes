import { setLang, t, useLang, type Lang } from '../lib/i18n'

const LANGS: { id: Lang; label: string; name: string }[] = [
  { id: 'pt', label: 'PT', name: 'Português' },
  { id: 'en', label: 'EN', name: 'English' },
]

/** Botões PT / EN do topo. */
export function LangSwitch() {
  const lang = useLang()
  return (
    <div className="lang-switch" role="group" aria-label={t('Idioma', 'Language')}>
      {LANGS.map((l) => (
        <button
          key={l.id}
          className="chip-btn"
          lang={l.id}
          aria-label={l.name}
          title={l.name}
          aria-pressed={lang === l.id}
          onClick={() => setLang(l.id)}
        >
          {l.label}
        </button>
      ))}
    </div>
  )
}
