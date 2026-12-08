import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import './editForm.css'
import './sheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type CheckInSheetProps = {
  open: boolean
  // The milestone's (or the goal's) measurable line, as the title.
  title?: string
  onCheckIn: (outcome: 'hit' | 'notYet', result: string) => void
  // After Not yet, what comes next (keep the date, move it, adjust) takes the form's place (M5).
  followUp?: ReactNode
  onClose: () => void
}

// The result field lives inside only while the sheet is open, so each
// check-in starts empty. The result is optional, so focus goes to the title
// rather than the field: on iOS the keyboard waits for a tap on it.
export function CheckInSheet({ open, title, onCheckIn, followUp, onClose }: CheckInSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()
  const heading = useRef<HTMLHeadingElement>(null)

  // On opening, and again when Not yet's choices take the form's place (the button tapped is gone).
  const followingUp = followUp !== undefined
  useEffect(() => {
    if (open) heading.current?.focus()
  }, [open, followingUp])

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId} ref={heading} tabIndex={-1}>
          {title}
        </h2>
      </header>
      {open && (followUp ?? <CheckInForm onCheckIn={onCheckIn} onCancel={onClose} />)}
    </dialog>
  )
}

type CheckInFormProps = {
  onCheckIn: (outcome: 'hit' | 'notYet', result: string) => void
  onCancel: () => void
}

function CheckInForm({ onCheckIn, onCancel }: CheckInFormProps) {
  const [result, setResult] = useState('')
  const resultId = useId()

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        onCheckIn('hit', result)
      }}
    >
      <p className="edit-form-note">How did it go?</p>
      <label htmlFor={resultId}>Result (optional)</label>
      <input
        id={resultId}
        value={result}
        autoComplete="off"
        onChange={(event) => setResult(event.target.value)}
      />

      <div className="edit-form-actions">
        <button type="button" className="edit-form-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="edit-form-cancel" onClick={() => onCheckIn('notYet', result)}>
          Not yet
        </button>
        <button type="submit" className="edit-form-save">
          Hit it
        </button>
      </div>
    </form>
  )
}
