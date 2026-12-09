import { useId } from 'react'
import { WHEN_LINES, type Choice, type Placement, type TaskDraft } from '../domain/add.ts'
import './AddSheet.css'
import { ChoiceChips } from './ChoiceChips.tsx'
import './editForm.css'
import './segments.css'
import { TimeField } from './TimeField.tsx'

const PLACEMENTS: { value: Placement; label: string }[] = [
  { value: 'onToday', label: 'On today' },
  { value: 'inBank', label: 'In the bank' },
  { value: 'onADay', label: 'On a day' },
]
// A one-off goal's step can also wait on the goal (spec 113).
const STEP_PLACEMENTS = [...PLACEMENTS, { value: 'later' as const, label: 'Later' }]

type TaskFormProps = {
  draft: TaskDraft
  goals: Choice[]
  goalsMessage?: string
  today: string
  canSave: boolean
  message?: string
  onChange: (changes: Partial<TaskDraft>) => void
  onSave: () => void
  // Add step: no goal to pick, and When offers Later.
  forStep?: boolean
}

// The Add sheet's Task tab (#117): what, When, one more field for the choice (the day and the
// time, the time, or the due date), a line saying what happens, and the goal as chips. Only
// the title is required, and on a day, the day.
export function TaskForm({ draft, goals, goalsMessage, today, canSave, message, onChange, onSave, forStep = false }: TaskFormProps) {
  const titleId = useId()
  const dueId = useId()
  const placementName = useId()
  const dayId = useId()
  const timeField = <TimeField time={draft.timeOfDay} onChange={(timeOfDay) => onChange({ timeOfDay })} />

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) onSave()
      }}
    >
      <label htmlFor={titleId}>What</label>
      <input
        id={titleId}
        data-autofocus
        value={draft.title}
        placeholder="Dentist cleaning"
        autoComplete="off"
        required
        onChange={(event) => onChange({ title: event.target.value })}
      />

      <fieldset className="task-form-placement">
        <legend>When</legend>
        {/* Native radios: arrow keys move the choice. */}
        <div className={forStep ? 'task-form-when is-four' : 'task-form-when'}>
          {(forStep ? STEP_PLACEMENTS : PLACEMENTS).map((placement) => (
            <label key={placement.value}>
              <input
                type="radio"
                name={placementName}
                value={placement.value}
                checked={draft.placement === placement.value}
                onChange={() => onChange({ placement: placement.value })}
              />
              {placement.label}
            </label>
          ))}
        </div>
      </fieldset>

      {draft.placement === 'onADay' && (
        <div className="add-form-row task-form-day">
          <div>
            <label htmlFor={dayId}>Day</label>
            <input id={dayId} type="date" min={today} required value={draft.day} onChange={(event) => onChange({ day: event.target.value })} />
          </div>
          {timeField}
        </div>
      )}
      {draft.placement === 'onToday' && timeField}
      {draft.placement === 'inBank' && (
        <>
          <label htmlFor={dueId}>Due by (optional)</label>
          <input id={dueId} type="date" min={today} value={draft.dueDate} onChange={(event) => onChange({ dueDate: event.target.value })} />
        </>
      )}
      <p className="edit-form-note">{WHEN_LINES[draft.placement]}</p>

      {!forStep && (
        <ChoiceChips
          legend="For a goal (optional)"
          choices={[{ id: '', label: 'None' }, ...goals]}
          value={draft.goalId}
          note={goalsMessage}
          onChange={(goalId) => onChange({ goalId })}
        />
      )}

      <div className="edit-form-footer">
        {message && (
          <p className="edit-form-note" role="status">
            {message}
          </p>
        )}
        <div className="edit-form-actions">
          <button type="submit" className="edit-form-save" disabled={!canSave}>
            Save
          </button>
        </div>
      </div>
    </form>
  )
}
