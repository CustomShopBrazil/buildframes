import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../lib/i18n'
import type { Progress } from '../lib/progress'
import type { MasteryItem } from '../types'

/** Mastered items count as owned. */
export type Tally = { total: number; owned: number; mastered: number }

export function tallyItems(items: MasteryItem[], p: Progress): Tally {
  const status = items.map((i) => p.items[i.unique_name])
  return { total: items.length, owned: status.filter(Boolean).length, mastered: status.filter((s) => s === 'mastered').length }
}

const TIP_WIDTH = 230
const TIP_HEIGHT = 130

/** Beside the row, or below it when there is no room. */
function tipPosition(row: DOMRect) {
  const beside = row.right + 10 + TIP_WIDTH <= window.innerWidth
  const top = beside ? row.top : row.bottom + 6
  return { left: beside ? row.right + 10 : row.left, top: Math.max(8, Math.min(top, window.innerHeight - TIP_HEIGHT)) }
}

type Props = { label: string; hint?: string | null; tally: Tally; pressed: boolean; onClick: () => void }

/** Row of a side list: gold = mastered, blue = owned but not mastered. Hovering explains it. */
export function GroupButton({ label, hint, tally: { total, owned, mastered }, pressed, onClick }: Props) {
  const [tip, setTip] = useState<{ left: number; top: number } | null>(null)
  const id = useId()
  const show = (el: Element) => setTip(tipPosition(el.getBoundingClientRect()))
  const hide = () => setTip(null)
  const visible = tip !== null

  // the tip is fixed on the screen: it would be left behind by a scroll
  useEffect(() => {
    if (!visible) return
    const close = () => setTip(null)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [visible])

  return (
    <>
      <button
        className="group"
        aria-pressed={pressed}
        aria-describedby={visible ? id : undefined}
        onClick={onClick}
        onPointerEnter={(e) => e.pointerType !== 'touch' && show(e.currentTarget)}
        onPointerLeave={hide}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && show(e.currentTarget)}
        onBlur={hide}
      >
        <span>
          {label}
          {hint && <small>{hint}</small>}
        </span>
        <span className="num">
          {mastered}/{total}
        </span>
        <span className="bar" aria-hidden="true">
          <i style={{ width: `${(mastered / total) * 100}%` }} />
          <i className="owned" style={{ width: `${((owned - mastered) / total) * 100}%` }} />
        </span>
      </button>
      {tip &&
        // outside the panel, which clips its content
        createPortal(
          <div id={id} role="tooltip" className="group-tip" style={{ ...tip, width: TIP_WIDTH }}>
            <b>{label}</b>
            <span className="owned">{t(`Tem: ${owned} de ${total}`, `Owned: ${owned} of ${total}`)}</span>
            <span className="mastered">{t(`Mestrado: ${mastered} de ${total}`, `Mastered: ${mastered} of ${total}`)}</span>
            <small>{t('A barra azul é só o que você tem e ainda não mestrou.', 'The blue bar is only what you own and have not mastered yet.')}</small>
          </div>,
          document.body,
        )}
    </>
  )
}
