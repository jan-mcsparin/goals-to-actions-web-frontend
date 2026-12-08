import { useId } from 'react'
import './sheet.css'
import './WrapUpSheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type WrapUpSheetProps = {
  open: boolean
  // How the week went and what closing it does (domain/week.ts, wrapUpLines).
  lines: string[]
  onConfirm: () => void
  onClose: () => void
}

export function WrapUpSheet({ open, lines, onConfirm, onClose }: WrapUpSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()

  return (
    <dialog ref={dialog} className="sheet wrap-up-sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>Wrap up this week?</h2>
      </header>
      <div className="wrap-up">
        {lines.map((line, index) => (
          <p key={line} className={index === 0 ? undefined : 'wrap-up-detail'}>
            {line}
          </p>
        ))}
        <p className="wrap-up-detail">Next week becomes this week. This can’t be undone.</p>
        <button type="button" className="wrap-up-confirm" onClick={onConfirm}>
          Wrap up this week
        </button>
        <button type="button" className="wrap-up-cancel" onClick={onClose}>
          Not yet
        </button>
      </div>
    </dialog>
  )
}
