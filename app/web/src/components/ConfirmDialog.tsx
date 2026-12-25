import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../lib/i18n'

type Props = { title: string; message: string; confirmLabel: string; onConfirm: () => void; onClose: () => void }

/**
 * Confirmação de uma ação que apaga algo. O foco começa em "Cancelar", e Esc ou um clique
 * fora também cancelam. Fica no `body`: dentro de um `.panel`, o recorte o cortaria.
 */
export function ConfirmDialog({ title, message, confirmLabel, onConfirm, onClose }: Props) {
  const id = useId()
  const cancel = useRef<HTMLButtonElement>(null)
  const confirm = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const before = document.activeElement
    cancel.current?.focus()
    // devolve o foco ao botão que abriu
    return () => {
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
    } else if (e.key === 'Tab') {
      // só há dois botões: o foco não sai do modal
      e.preventDefault()
      const next = document.activeElement === cancel.current ? confirm : cancel
      next.current?.focus()
    }
  }

  return createPortal(
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()} onKeyDown={onKeyDown}>
      <div className="modal panel" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-text`}>{message}</p>
        <div className="actions">
          <button ref={cancel} className="btn ghost" onClick={onClose}>
            {t('Cancelar', 'Cancel')}
          </button>
          <button
            ref={confirm}
            className="btn danger"
            onClick={() => {
              onConfirm()
              onClose()
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
