import { useId, useState } from 'react'
import './editForm.css'
import './sheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type StepSheetProps = {
  open: boolean
  title?: string
  // A waiting step on an active goal can be put on a day, from today on.
  canPlace: boolean
  today: string
  onPlace: (day: string) => void
  onDelete: () => void
  onClose: () => void
}

// What a step's title opens: Put on a day for a waiting step, then Delete step, last and set apart.
// A step already in the week is moved on Today or Week, as any task is.
export function StepSheet({ open, title, canPlace, today, onPlace, onDelete, onClose }: StepSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="sheet-close" onClick={onClose}>
          Close
        </button>
      </header>
      {open && canPlace && <PlaceForm today={today} onPlace={onPlace} />}
      <button type="button" className="sheet-delete" onClick={onDelete}>
        Delete step
      </button>
    </dialog>
  )
}

// Lives inside only while the sheet is open, so each opening starts on today.
function PlaceForm({ today, onPlace }: { today: string; onPlace: (day: string) => void }) {
  const [day, setDay] = useState(today)
  const dayId = useId()

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (day >= today) onPlace(day)
      }}
    >
      <label htmlFor={dayId}>Put on a day</label>
      <input id={dayId} type="date" value={day} min={today} required onChange={(event) => setDay(event.target.value)} />
      <div className="edit-form-actions">
        <button type="submit" className="edit-form-save" disabled={!day || day < today}>
          Put it there
        </button>
      </div>
    </form>
  )
}
