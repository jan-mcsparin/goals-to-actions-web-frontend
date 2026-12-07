import { useId, useState } from 'react'
import type { Milestone } from '../api/types.ts'
import { milestoneDateNote, parsedMilestone, type DateRange, type MilestoneDraft } from '../domain/goalDetail.ts'
import { dateNote, moved, orderPlace, type MilestoneSheetView } from '../domain/milestoneSheet.ts'
import './editForm.css'
import './MilestoneSheet.css'
import { OrderRow } from './OrderRow.tsx'
import './sheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type MilestoneSheetProps = {
  open: boolean
  view?: MilestoneSheetView
  // The goal's milestones as the page has them, and the one this sheet is for (a new one's
  // id is made when the sheet opens).
  milestones: Milestone[]
  milestoneId?: string
  initial: MilestoneDraft
  // From the goal's start to its deadline.
  dateRange?: DateRange
  // Names a date's year in a note only when it isn't this year's.
  today: string
  // A failed save, shown in the sheet.
  message?: string
  onCheckIn: () => void
  // Absent for a new milestone.
  onDelete?: () => void
  // Settles once the save is done or has failed; the place is sent only while Order shows.
  onSave: (draft: MilestoneDraft, place: number | undefined) => Promise<void>
  onClose: () => void
}

// One sheet for a milestone (spec 115): tapped on the timeline, or new from + Add milestone.
// The fields live inside only while the sheet is open, so each opening starts from the
// milestone as saved; a failed save keeps what was typed.
export function MilestoneSheet({ open, view, onClose, ...form }: MilestoneSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>{view?.heading}</h2>
        <button type="button" className="sheet-close" onClick={onClose}>
          Cancel
        </button>
      </header>
      {open && view && form.milestoneId && <MilestoneForm key={form.milestoneId} {...form} view={view} milestoneId={form.milestoneId} />}
    </dialog>
  )
}

type MilestoneFormProps = Omit<MilestoneSheetProps, 'open' | 'view' | 'onClose' | 'milestoneId'> & {
  view: MilestoneSheetView
  milestoneId: string
}

function MilestoneForm({ view, milestones, milestoneId, initial, dateRange, today, message, onCheckIn, onDelete, onSave }: MilestoneFormProps) {
  const [draft, setDraft] = useState(initial)
  const [place, setPlace] = useState(() => orderPlace(milestones, milestoneId).index)
  const [saving, setSaving] = useState(false)
  const ids = { line: useId(), date: useId(), dateNote: useId() }
  const ordering = view.orderable && draft.targetDate === ''
  const order = orderPlace(milestones, milestoneId, place)
  const dateProblem = dateRange && milestoneDateNote(draft.targetDate, dateRange, today)
  const canSave = !view.readOnly && !saving && dateRange !== undefined && parsedMilestone(draft, { startDate: dateRange.min, deadline: dateRange.max }) !== undefined

  function changeDate(targetDate: string) {
    setDraft((before) => ({ ...before, targetDate }))
    // A date hides Order; cleared, it shows again from where the milestone sits (decision 7).
    if (targetDate) setPlace(orderPlace(milestones, milestoneId).index)
  }

  if (view.readOnly) {
    return (
      <button type="button" className="sheet-delete" onClick={onDelete}>
        Delete milestone
      </button>
    )
  }

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!canSave) return
        setSaving(true)
        void onSave(draft, ordering ? place : undefined).finally(() => setSaving(false))
      }}
    >
      {view.notYetLine && <p className="edit-form-note">{view.notYetLine}</p>}
      {view.checkIn && (
        <button type="button" className="milestone-sheet-check-in" onClick={onCheckIn}>
          Check in
        </button>
      )}

      <label htmlFor={ids.line}>Measurable line</label>
      <input
        id={ids.line}
        value={draft.measurableLine}
        autoComplete="off"
        required
        onChange={(event) => setDraft((before) => ({ ...before, measurableLine: event.target.value }))}
      />

      <label htmlFor={ids.date}>Date (optional)</label>
      <input
        id={ids.date}
        type="date"
        value={draft.targetDate}
        min={dateRange?.min}
        max={dateRange?.max}
        aria-describedby={ids.dateNote}
        onChange={(event) => changeDate(event.target.value)}
      />
      <p id={ids.dateNote} className="edit-form-note">
        {dateProblem ?? dateNote(draft.targetDate)}
      </p>

      {ordering && (
        <OrderRow label={order.label} up={order.up} down={order.down} onMove={(direction) => setPlace(moved(milestones, milestoneId, place, direction))} />
      )}

      {message && (
        <p className="edit-form-note" role="status">
          {message}
        </p>
      )}

      {onDelete && (
        <button type="button" className="sheet-delete" onClick={onDelete}>
          Delete milestone
        </button>
      )}

      <div className="edit-form-actions">
        <button type="submit" className="edit-form-save milestone-sheet-save" disabled={!canSave}>
          Save
        </button>
      </div>
    </form>
  )
}
