import { t } from '../lib/i18n'
import { wikiUrl } from '../lib/wiki'

/** Link para a página na wiki oficial, numa aba nova. */
export function WikiLink({ name, label = 'Wiki', className = 'wiki-link' }: { name: string; label?: string; className?: string }) {
  return (
    <a
      className={className}
      href={wikiUrl(name)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${name} ${t('na wiki oficial', 'on the official wiki')}`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {label} ↗
    </a>
  )
}
