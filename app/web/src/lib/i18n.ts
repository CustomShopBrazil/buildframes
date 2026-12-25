/**
 * Idioma do site, salvo neste navegador: inglês, ou português se o usuário escolher.
 *
 * Os textos ficam ao lado de onde são usados: `t('Fechar', 'Close')`. O `App` usa
 * `useLang()`, então trocar o idioma renderiza a árvore toda de novo. Por isso, `t`
 * só pode ser chamado durante o render ou num evento, nunca numa constante de módulo:
 * nesse caso, guarde um `Text` e traduza com `tr` ao mostrar.
 *
 * Os nomes de itens e mods também seguem o idioma: ver `displayName` em `names.ts`.
 */
import { useSyncExternalStore } from 'react'

export type Lang = 'pt' | 'en'
export type Text = readonly [pt: string, en: string]

export const LANG_KEY = 'tennospath:lang'

function read(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === 'pt' ? 'pt' : 'en'
  } catch {
    return 'en'
  }
}

let current: Lang = read()
const listeners = new Set<() => void>()

/** Código do idioma para `Intl` e para o `lang` da página. */
export const langTag = () => (current === 'en' ? 'en' : 'pt-BR')

function syncDocument() {
  document.documentElement.lang = langTag()
}
syncDocument()

export const getLang = () => current

export function setLang(lang: Lang) {
  current = lang
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    // sem armazenamento: vale só até fechar a aba
  }
  syncDocument()
  for (const l of listeners) l()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useLang = (): Lang => useSyncExternalStore(subscribe, getLang)

export const t = (pt: string, en: string) => (current === 'en' ? en : pt)
export const tr = (text: Text) => t(...text)
