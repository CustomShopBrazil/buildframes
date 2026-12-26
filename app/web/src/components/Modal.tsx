import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

type Props = { title: string; alert?: boolean; onClose: () => void; children: ReactNode }

/**
 * Janela sobre a página. O foco começa no controle com `data-autofocus` e não sai dela; Esc ou um
 * clique fora fecham. Fica no `body`: dentro de um `.panel`, o recorte a cortaria.
 */
export function Modal({ title, alert = false, onClose, children }: Props) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const before = document.activeElement
    box.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    // devolve o foco ao botão que abriu
    return () => {
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])

  const onKeyDown = (e: KeyboardEvent) => {
    // events bubble through the portal: whatever opened the dialog must not react to them
    e.stopPropagation()
    if (e.key === 'Escape') {
      onClose()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const controls = [...(box.current?.querySelectorAll<HTMLElement>('button:enabled, input:enabled:not([hidden]), textarea, a[href]') ?? [])]
      const at = controls.indexOf(document.activeElement as HTMLElement)
      const next = e.shiftKey ? (at <= 0 ? controls.length - 1 : at - 1) : (at + 1) % controls.length
      controls[next]?.focus()
    }
  }

  return createPortal(
    <div className="modal-backdrop" onClick={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) onClose()
      }} onKeyDown={onKeyDown}>
      <div
        ref={box}
        className="modal panel"
        role={alert ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        <div id={`${id}-body`}>{children}</div>
      </div>
    </div>,
    document.body,
  )
}
