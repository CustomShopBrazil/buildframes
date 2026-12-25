import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { t } from '../lib/i18n'

/** Páginas de dentro da Maestria. */
const MASTERY_PATHS = ['/mastery', '/arsenal', '/planets', '/regions']

/** Menu do topo. "Maestria" abre a explicação; a seta (ou o mouse em cima) mostra o submenu. */
export function Nav() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const group = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const inside = MASTERY_PATHS.includes(pathname)

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => !group.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const close = () => setOpen(false)
  return (
    <nav className="nav" aria-label={t('Principal', 'Main')}>
      <div
        ref={group}
        className="nav-group"
        // no toque, quem abre é a seta
        onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && close()}
        onBlur={(e) => e.relatedTarget && !group.current?.contains(e.relatedTarget) && close()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            close()
            toggle.current?.focus()
          }
        }}
      >
        <NavLink to="/mastery" className={inside ? 'active' : undefined} onClick={close}>
          {t('Maestria', 'Mastery')}
        </NavLink>
        <button
          ref={toggle}
          className="nav-toggle"
          aria-expanded={open}
          aria-label={t('Submenu de Maestria', 'Mastery submenu')}
          // com o mouse já está aberto pelo hover: o clique não deve fechar
          onClick={(e) => setOpen(e.detail > 0 && matchMedia('(hover: hover)').matches ? true : !open)}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M1.5 3.5 5 7l3.5-3.5" />
          </svg>
        </button>
        {open && (
          <div className="submenu">
            <NavLink to="/arsenal" onClick={close}>
              Arsenal
            </NavLink>
            <NavLink to="/planets" onClick={close}>
              {t('Planetas', 'Planets')}
            </NavLink>
            <NavLink to="/regions" onClick={close}>
              {t('Regiões', 'Regions')}
            </NavLink>
          </div>
        )}
      </div>
      <NavLink to="/updates">{t('Por update', 'By update')}</NavLink>
    </nav>
  )
}
