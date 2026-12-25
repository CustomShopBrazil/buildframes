import { langTag, t } from './i18n'

type Named = { name: string; name_en: string }

/** Nome de um item ou mod no idioma do site. A wiki usa sempre `name_en`. */
export const displayName = (i: Named) => t(i.name, i.name_en)

/** Ordem alfabética pelo nome mostrado. */
export const byName = (a: Named, b: Named) => displayName(a).localeCompare(displayName(b), langTag())

/** Busca pelo nome em inglês ou pelo traduzido, em qualquer idioma. `q` já em minúsculas. */
export const matchesName = (i: Named, q: string) =>
  i.name_en.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
