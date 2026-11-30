import { useId, useState } from 'react'
import './editForm.css'
import './sheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type AddStepSheetProps = {
  open: boolean
  // The title, and the due date or ''.
  onSave: (title: string, dueDate: string) => void
  onClose: () => void
}

// The fields live inside only while the sheet is open, so each opening starts empty.
export function AddStepSheet({ open, onSave, onClose }: AddStepSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>Add step</h2>
      </header>
      {open && <StepForm onSave={onSave} onCancel={onClose} />}
    </dialog>
  )
}

function StepForm({ onSave, onCancel }: { onSave: (title: string, dueDate: string) => void; onCancel: () => void }) {
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState('')
  const titleId = useId()
  const dueId = useId()
  const canSave = title.trim() !== ''

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) onSave(title, dueDate)
      }}
    >
      <label htmlFor={titleId}>Title</label>
      <input id={titleId} value={title} autoComplete="off" required onChange={(event) => setTitle(event.target.value)} />

      <label htmlFor={dueId}>Due date (optional)</label>
      <input id={dueId} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />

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
