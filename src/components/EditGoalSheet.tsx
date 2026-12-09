import { useId, useState } from 'react'
import { canSaveEdit, editFields, typeLine, type GoalEditDraft } from '../domain/goalEdit.ts'
import type { GoalEditSheet } from '../hooks/useGoalEdit.ts'
import './editForm.css'
import './sheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type EditGoalSheetProps = GoalEditSheet & {
  open: boolean
  // Settles once the save is done or has failed; the sheet closes only on a save.
  onSave: (draft: GoalEditDraft) => Promise<void>
  onClose: () => void
}

// Edit goal (#114): everything the person typed, never the type. The
// fields live inside only while the sheet is open, so each opening starts
// from the saved goal; a failed save keeps them, with its message.
export function EditGoalSheet({ open, onClose, ...form }: EditGoalSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>Edit goal</h2>
      </header>
      {open && <EditGoalForm onCancel={onClose} {...form} />}
    </dialog>
  )
}

type EditGoalFormProps = Omit<EditGoalSheetProps, 'open' | 'onClose'> & {
  onCancel: () => void
}

function EditGoalForm({ type, initial, aspirations, aspirationsMessage, deadlineMin, message, onSave, onCancel }: EditGoalFormProps) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const fields = editFields(type)
  const canSave = canSaveEdit(draft) && !saving
  const ids = { label: useId(), line: useId(), aspiration: useId(), note: useId(), baseline: useId(), deadline: useId() }

  function change(changes: Partial<GoalEditDraft>) {
    setDraft((before) => ({ ...before, ...changes }))
  }

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!canSave) return
        setSaving(true)
        void onSave(draft).finally(() => setSaving(false))
      }}
    >
      <label htmlFor={ids.label}>Goal</label>
      <input id={ids.label} value={draft.label} required autoComplete="off" onChange={(event) => change({ label: event.target.value })} />

      <label htmlFor={ids.line}>{fields.lineLabel}</label>
      <input
        id={ids.line}
        value={draft.measurableLine}
        required
        autoComplete="off"
        onChange={(event) => change({ measurableLine: event.target.value })}
      />

      <label htmlFor={ids.aspiration}>What’s this for?</label>
      <select
        id={ids.aspiration}
        value={draft.aspirationId}
        aria-describedby={aspirationsMessage ? ids.note : undefined}
        onChange={(event) => change({ aspirationId: event.target.value })}
      >
        <option value="">None</option>
        {aspirations.map((aspiration) => (
          <option key={aspiration.id} value={aspiration.id}>
            {aspiration.label}
          </option>
        ))}
      </select>
      {aspirationsMessage && (
        <p id={ids.note} className="edit-form-note">
          {aspirationsMessage}
        </p>
      )}

      {fields.baseline && (
        <>
          <label htmlFor={ids.baseline}>Where you started</label>
          <input
            id={ids.baseline}
            value={draft.baseline}
            placeholder={fields.baselineExample}
            autoComplete="off"
            onChange={(event) => change({ baseline: event.target.value })}
          />
        </>
      )}

      <label htmlFor={ids.deadline}>Deadline (optional)</label>
      <input
        id={ids.deadline}
        type="date"
        value={draft.deadline}
        min={deadlineMin}
        onChange={(event) => change({ deadline: event.target.value })}
      />

      <p className="edit-form-note">{typeLine(type)}</p>

      <div className="edit-form-footer">
        {message && (
          <p className="edit-form-note" role="status">
            {message}
          </p>
        )}
        <div className="edit-form-actions">
          <button type="button" className="edit-form-cancel" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="edit-form-save" disabled={!canSave}>
            Save
          </button>
        </div>
      </div>
    </form>
  )
}
