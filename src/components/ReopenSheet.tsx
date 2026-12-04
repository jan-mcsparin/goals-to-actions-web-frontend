import { useId, useState } from 'react'
import { milestoneDateNote, parsedReopen, type DateRange, type MilestoneDraft, type ReopenChanges } from '../domain/goalDetail.ts'
import './editForm.css'
import './sheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type ReopenSheetProps = {
  open: boolean
  // Move the date asks only for a date; Adjust asks for the line and a date.
  mode: 'move' | 'adjust'
  initial: MilestoneDraft
  dateRange?: DateRange
  // Names a date's year in a note only when it isn't this year's.
  today: string
  onSave: (changes: ReopenChanges) => void
  onClose: () => void
}

// The fields live inside only while the sheet is open, so each opening starts
// from the milestone as it is.
export function ReopenSheet({ open, mode, initial, dateRange, today, onSave, onClose }: ReopenSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>{mode === 'move' ? 'Move the date' : 'Adjust the milestone'}</h2>
      </header>
      {open && dateRange && (
        <ReopenForm
          mode={mode}
          initial={initial}
          dateRange={dateRange}
          today={today}
          onSave={onSave}
          onCancel={onClose}
        />
      )}
    </dialog>
  )
}

type ReopenFormProps = {
  mode: 'move' | 'adjust'
  initial: MilestoneDraft
  dateRange: DateRange
  today: string
  onSave: (changes: ReopenChanges) => void
  onCancel: () => void
}

function ReopenForm({ mode, initial, dateRange, today, onSave, onCancel }: ReopenFormProps) {
  const [measurableLine, setMeasurableLine] = useState(initial.measurableLine)
  const [targetDate, setTargetDate] = useState(initial.targetDate)
  const lineId = useId()
  const dateId = useId()
  const dateNoteId = useId()
  const dateProblem = milestoneDateNote(targetDate, dateRange, today)
  const changes = parsedReopen(mode, { measurableLine, targetDate }, { startDate: dateRange.min, deadline: dateRange.max })

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (changes) onSave(changes)
      }}
    >
      {mode === 'adjust' && (
        <>
          <label htmlFor={lineId}>Measurable line</label>
          <input
            id={lineId}
            value={measurableLine}
            autoComplete="off"
            required
            onChange={(event) => setMeasurableLine(event.target.value)}
          />
        </>
      )}

      <label htmlFor={dateId}>{mode === 'move' ? 'New date' : 'Date (optional)'}</label>
      <input
        id={dateId}
        type="date"
        value={targetDate}
        min={dateRange.min}
        max={dateRange.max}
        aria-describedby={dateProblem ? dateNoteId : undefined}
        required={mode === 'move'}
        onChange={(event) => setTargetDate(event.target.value)}
      />
      {dateProblem && (
        <p id={dateNoteId} className="edit-form-note">
          {dateProblem}
        </p>
      )}
      <p className="edit-form-note">Later milestones move by the same amount, up to the deadline.</p>

      <div className="edit-form-actions">
        <button type="button" className="edit-form-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="edit-form-save" disabled={!changes}>
          Save
        </button>
      </div>
    </form>
  )
}
