import type { MouseEvent } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  onConfirm: () => void
  onClose: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Hapus',
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const dialogRef = useModalDialog(open)

  const handleBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog confirm-dialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-description"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={handleBackdropClick}
    >
      <div className="dialog-simple-head">
        <h2 id="confirm-title" className="dialog-title">
          {title}
        </h2>
        <p id="confirm-description" className="dialog-subtitle">
          {description}
        </p>
      </div>
      <div className="dialog-footer">
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          Batal
        </button>
        <button type="button" className="btn btn--danger" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
