import { useEffect, useRef } from 'react'

/**
 * Mengelola <dialog> native: showModal, kunci scroll body, dan pengembalian fokus ke elemen
 * pemicu — termasuk ketika dialog di-unmount langsung oleh React saat ditutup.
 */
export function useModalDialog(open: boolean) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !open) return

    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!dialog.open) dialog.showModal()
    document.body.classList.add('modal-open')

    return () => {
      if (dialog.open) dialog.close()
      document.body.classList.remove('modal-open')
      // Kembalikan fokus setelah React selesai melepas dialog dari DOM.
      window.requestAnimationFrame(() => {
        if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus()
      })
    }
  }, [open])

  return dialogRef
}
