import { useEffect, type ReactNode } from 'react'
import { t } from '../lib/i18n'

/** Painel lateral (detalhes de um item ou mod). Fecha com Esc ou no X. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="drawer panel" role="dialog" aria-label={title}>
        <button className="drawer-close" onClick={onClose} aria-label={t('Fechar', 'Close')}>
          ×
        </button>
        {children}
      </aside>
    </>
  )
}
