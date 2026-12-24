/** Página do item na wiki oficial de Warframe (wiki.warframe.com), pelo nome em inglês. */
export const WIKI_BASE = 'https://wiki.warframe.com/w/'

export function wikiUrl(nameEn: string): string {
  // relíquias ficam sem o "Relic" no título da página (Lith V20)
  const page = nameEn.trim().replace(/ Relic$/, '').replace(/\s+/g, '_')
  return WIKI_BASE + encodeURIComponent(page)
}
