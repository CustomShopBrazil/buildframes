import { t } from '../lib/i18n'
import { Modal } from './Modal'

type Props = { title: string; message: string; confirmLabel: string; onConfirm: () => void; onClose: () => void }

/** Confirmação de uma ação que apaga algo. O foco começa em "Cancelar". */
export function ConfirmDialog({ title, message, confirmLabel, onConfirm, onClose }: Props) {
  return (
    <Modal title={title} alert onClose={onClose}>
      <p>{message}</p>
      <div className="actions">
        <button className="btn ghost" data-autofocus onClick={onClose}>
          {t('Cancelar', 'Cancel')}
        </button>
        <button
          className="btn danger"
          onClick={() => {
            onConfirm()
            onClose()
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
