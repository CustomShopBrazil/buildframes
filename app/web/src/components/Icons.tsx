import { t } from '../lib/i18n'
import type { Polarity } from '../types'

/** Tennos Path mark: a double diamond, drawn for this project (no game art). */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M16 2 30 16 16 30 2 16Z" stroke="currentColor" strokeWidth="1.5" />
      <path d="M16 8 24 16 16 24 8 16Z" fill="currentColor" opacity="0.25" />
      <path d="M16 8v16M8 16h16" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

/** Seta entrando na bandeja (baixar) ou saindo dela (`up`, importar). */
export function TrayIcon({ up = false }: { up?: boolean }) {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d={up ? 'M8 10.5V2M4.5 5.5 8 2l3.5 3.5' : 'M8 2v8.5M4.5 7 8 10.5 11.5 7'} />
      <path d="M2 10.5V14h12v-3.5" />
    </svg>
  )
}

export const POLARITIES: Polarity[] = ['madurai', 'vazarin', 'naramon', 'zenurik', 'unairu', 'penjaga', 'umbra']

export const POLARITY_LABEL: Record<Polarity, string> = {
  madurai: 'Madurai',
  vazarin: 'Vazarin',
  naramon: 'Naramon',
  zenurik: 'Zenurik',
  unairu: 'Unairu',
  penjaga: 'Penjaga',
  umbra: 'Umbra',
  universal: 'Universal',
  any: 'Qualquer',
}

/**
 * `true` = usa os ícones do jogo em `public/polarities/<nome>.svg`, baixados da
 * WARFRAME Wiki oficial (ver o README de lá). A DE não publica esses ícones no
 * PublicExport. `false` = usa os desenhos abaixo.
 */
export const OFFICIAL_POLARITY_ICONS = true

/** Polaridades que têm arquivo em `public/polarities/`; as outras usam o desenho. */
const OFFICIAL_FILES = new Set<Polarity>(['madurai', 'vazarin', 'naramon', 'zenurik', 'unairu', 'penjaga', 'umbra'])

/**
 * Glifos próprios do site: reserva quando `OFFICIAL_POLARITY_ICONS` está
 * desligado, e para `universal` e `any`, que não têm arquivo.
 */
const GLYPHS: Record<Polarity, string> = {
  // duas lâminas em "V" invertido
  madurai: 'M12 2.5 20.5 21h-3.4L12 9.6 6.9 21H3.5Z M12 13.2 15.2 21H8.8Z',
  // escudo em gota apontando para baixo
  vazarin: 'M3.5 4h17L12 21.5Z M7.6 6.6 12 15.8l4.4-9.2Z',
  // traço horizontal com marca central
  naramon: 'M2.5 10.5h19v3h-19Z M12 4.5l3 4.5H9Z M12 19.5l-3-4.5h6Z',
  // dois arcos em espiral
  zenurik: 'M4 15.5c0-5.8 4.2-10 9.6-10 3 0 5.6 1.3 6.9 3.4-1.7-1-3.6-1.5-5.6-1.5-4.4 0-7.7 3.1-7.7 7.4 0 1.9.7 3.7 1.9 5C6 19 4 17.4 4 15.5Z M10.6 15.3c0-2.6 1.9-4.5 4.4-4.5 1.5 0 2.8.6 3.7 1.7-.5-.1-1-.2-1.6-.2-2.1 0-3.7 1.5-3.7 3.6 0 1 .4 1.9 1 2.6-2.1-.3-3.8-1.6-3.8-3.2Z',
  // lança vertical com ganchos laterais
  unairu: 'M10.6 2.5h2.8v19h-2.8Z M4 8.5l5 3.5-5 3.5Z M20 8.5l-5 3.5 5 3.5Z',
  // forquilha de três pontas
  penjaga: 'M10.7 9h2.6v12.5h-2.7Z M12 2.5l2.6 5H9.4Z M4 4.5l4.5 4.2-1.7 1.7L3 6.6Z M20 4.5l-4.5 4.2 1.7 1.7L21 6.6Z',
  // lua crescente com haste
  umbra: 'M12 2.5a9.5 9.5 0 1 0 6.7 16.2A7.4 7.4 0 0 1 12 2.5Z M15.2 7.5h2.3v9h-2.3Z',
  universal: 'M10.8 3h2.4v18h-2.4Z M3 10.8h18v2.4H3Z',
  any: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17Zm0 2.6a5.9 5.9 0 1 0 0 11.8 5.9 5.9 0 0 0 0-11.8Z',
}

export function PolarityIcon({ polarity, size = 16 }: { polarity: Polarity | null; size?: number }) {
  if (!polarity) return null
  const label = polarity === 'any' ? t('Qualquer', 'Any') : POLARITY_LABEL[polarity]
  if (OFFICIAL_POLARITY_ICONS && OFFICIAL_FILES.has(polarity)) {
    const url = `/polarities/${polarity}.svg`
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className="pol-img"
        style={{ width: size, height: size, maskImage: `url(${url})`, WebkitMaskImage: `url(${url})` }}
      />
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" role="img" aria-label={label}>
      <title>{label}</title>
      <path d={GLYPHS[polarity]} />
    </svg>
  )
}

/** Silhueta usada quando o item não tem imagem. */
export function Placeholder({ size = 64 }: { size?: number }) {
  return (
    <svg className="placeholder-glyph" width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M16 3 29 16 16 29 3 16Z" stroke="currentColor" />
    </svg>
  )
}
