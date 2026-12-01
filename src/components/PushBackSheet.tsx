import { useId, useState } from 'react'
import './editForm.css'
import './sheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type PushBackSheetProps = {
  open: boolean
  today: string
  onSave: (deadline: string) => void
  onClose: () => void
}

// A slipped goal's new deadline (spec 036): a day from today on, picked by the person, nothing
// suggested. The field lives inside only while the sheet is open, so each opening starts empty.
export function PushBackSheet({ open, today, onSave, onClose }: PushBackSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>Push it back</h2>
      </header>
      {open && <DeadlineForm today={today} onSave={onSave} onCancel={onClose} />}
    </dialog>
  )
}

function DeadlineForm({ today, onSave, onCancel }: { today: string; onSave: (deadline: string) => void; onCancel: () => void }) {
  const [deadline, setDeadline] = useState('')
  const deadlineId = useId()
  const canSave = deadline !== '' && deadline >= today

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) onSave(deadline)
      }}
    >
      <label htmlFor={deadlineId}>New deadline</label>
      <input id={deadlineId} type="date" value={deadline} min={today} required onChange={(event) => setDeadline(event.target.value)} />

      <div className="edit-form-actions">
        <button type="button" className="edit-form-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="edit-form-save" disabled={!canSave}>
          Save
        </button>
      </div>
    </form>
  )
}
