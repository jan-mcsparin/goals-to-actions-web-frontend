import { useId } from 'react'
import {
  FLEXIBLE_OPTIONS,
  MONTH_DAY_OPTIONS,
  monthDayNote,
  toggleWeekday,
  WEEKDAY_CHOICES,
  type Choice,
  type RecurringDraft,
} from '../domain/add.ts'
import './AddSheet.css'
import './editForm.css'

type RecurringFormProps = {
  draft: RecurringDraft
  aspirations: Choice[]
  aspirationsMessage?: string
  canSave: boolean
  message?: string
  onChange: (changes: Partial<RecurringDraft>) => void
  onSave: () => void
  // Shown when editing: Cancel beside Save.
  onCancel?: () => void
}

// The Add sheet's Recurring tab, and the edit sheet's form (RecurringEditSheet): a name, a fixed day (every week on one or
// more weekdays, or every month on a day, the last day included) or a flexible rhythm, and, optionally, an aspiration; with
// none it belongs to Keep life running. Opened on this tab, the sheet focuses
// Fixed day (AddSheet), so no keyboard comes up until a field is tapped.
export function RecurringForm({
  draft,
  aspirations,
  aspirationsMessage,
  canSave,
  message,
  onChange,
  onSave,
  onCancel,
}: RecurringFormProps) {
  const nameId = useId()
  const repeatId = useId()
  const onId = useId()
  const dayNoteId = useId()
  const dayNote = monthDayNote(draft.dayOfMonth)
  const aspirationId = useId()
  const aspirationsNoteId = useId()

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) onSave()
      }}
    >
      <label htmlFor={nameId}>Name</label>
      <input
        id={nameId}
        value={draft.name}
        placeholder="Take out the trash"
        autoComplete="off"
        required
        onChange={(event) => onChange({ name: event.target.value })}
      />

      <div className="add-choice" role="group" aria-label="Repeats">
        <button data-autofocus type="button" aria-pressed={draft.fixedDay} onClick={() => onChange({ fixedDay: true })}>
          Fixed day
        </button>
        <button type="button" aria-pressed={!draft.fixedDay} onClick={() => onChange({ fixedDay: false })}>
          Flexible
        </button>
      </div>

      {draft.fixedDay ? (
        <>
          <div className="add-choice" role="group" aria-label="Repeats every">
            <button type="button" aria-pressed={draft.every === 'week'} onClick={() => onChange({ every: 'week' })}>
              Every week
            </button>
            <button type="button" aria-pressed={draft.every === 'month'} onClick={() => onChange({ every: 'month' })}>
              Every month
            </button>
          </div>
          {draft.every === 'week' ? (
            <>
              <p id={onId} className="add-form-label">
                On
              </p>
              <div className="add-choice add-weekdays" role="group" aria-labelledby={onId}>
                {WEEKDAY_CHOICES.map(({ weekday, label }) => (
                  <button
                    key={weekday}
                    type="button"
                    aria-pressed={draft.weekdays.includes(weekday)}
                    onClick={() => onChange({ weekdays: toggleWeekday(draft.weekdays, weekday) })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <label htmlFor={repeatId}>Day</label>
              <select
                id={repeatId}
                value={String(draft.dayOfMonth)}
                aria-describedby={dayNote ? dayNoteId : undefined}
                onChange={(event) => onChange({ dayOfMonth: Number(event.target.value) })}
              >
                {MONTH_DAY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {dayNote && (
                <p id={dayNoteId} className="edit-form-note">
                  {dayNote}
                </p>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <label htmlFor={repeatId}>How often</label>
          <select id={repeatId} value={draft.flexible} onChange={(event) => onChange({ flexible: event.target.value })}>
            {FLEXIBLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </>
      )}

      <label htmlFor={aspirationId}>Under an aspiration (optional)</label>
      <select
        id={aspirationId}
        value={draft.aspirationId}
        aria-describedby={aspirationsMessage ? aspirationsNoteId : undefined}
        onChange={(event) => onChange({ aspirationId: event.target.value })}
      >
        <option value="">None (Keep life running)</option>
        {aspirations.map((aspiration) => (
          <option key={aspiration.id} value={aspiration.id}>
            {aspiration.label}
          </option>
        ))}
      </select>
      {aspirationsMessage && (
        <p id={aspirationsNoteId} className="edit-form-note">
          {aspirationsMessage}
        </p>
      )}

      <div className="edit-form-footer">
        {message && (
          <p className="edit-form-note" role="status">
            {message}
          </p>
        )}
        <div className="edit-form-actions">
          {onCancel && (
            <button type="button" className="edit-form-cancel" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button type="submit" className="edit-form-save" disabled={!canSave}>
            Save
          </button>
        </div>
      </div>
    </form>
  )
}
