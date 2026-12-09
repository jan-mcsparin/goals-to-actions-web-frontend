import { useEffect, useId, useRef } from 'react'
import { deadlineNote, NEW_ASPIRATION, type Choice, type GoalDraft } from '../domain/add.ts'
import { GOAL_TYPES, goalTypeCopy } from '../domain/goalTypes.ts'
import './AddSheet.css'
import { ChoiceChips } from './ChoiceChips.tsx'
import './editForm.css'
import { TargetFields } from './TargetFields.tsx'

type GoalFormProps = {
  draft: GoalDraft
  today: string
  aspirations: Choice[]
  aspirationsMessage?: string
  canSave: boolean
  message?: string
  onChange: (changes: Partial<GoalDraft>) => void
  onSave: () => void
}

// The Add sheet's Goal tab (#117). The type comes first, as three cards that say what each is,
// and nothing else shows until one is picked; the person picks it, it's never guessed. Then the
// type stays at the top as segments, with the fields and examples of that type. Focus stays where
// the person tapped, so no keyboard comes up until they tap a field. Opened on this tab, the
// sheet focuses the first card (AddSheet).
export function GoalForm({ draft, today, aspirations, aspirationsMessage, canSave, message, onChange, onSave }: GoalFormProps) {
  const askId = useId()
  // A card picked goes away; focus moves to its segment, not into a field, so no keyboard comes up.
  const pickedCard = useRef(false)
  const segments = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!draft.type || !pickedCard.current) return
    pickedCard.current = false
    segments.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
  }, [draft.type])

  if (!draft.type) {
    return (
      <div className="edit-form" role="group" aria-labelledby={askId}>
        <p id={askId} className="goal-form-ask">
          What kind of goal?
        </p>
        {GOAL_TYPES.map(({ type, label, description }, index) => (
          <button
            key={type}
            type="button"
            className="goal-type-card"
            aria-label={label}
            aria-describedby={`${askId}-${type}`}
            data-autofocus={index === 0 || undefined}
            onClick={() => {
              pickedCard.current = true
              onChange({ type })
            }}
          >
            <strong>{label}</strong>
            <span id={`${askId}-${type}`}>{description}</span>
          </button>
        ))}
      </div>
    )
  }

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) onSave()
      }}
    >
      <div ref={segments} className="add-choice" role="group" aria-label="Kind of goal">
        {GOAL_TYPES.map(({ type, label }) => (
          <button key={type} type="button" aria-pressed={draft.type === type} onClick={() => onChange({ type })}>
            {label}
          </button>
        ))}
      </div>
      <p className="edit-form-note goal-form-description">{goalTypeCopy(draft.type).description}</p>

      <GoalFields draft={draft} today={today} aspirations={aspirations} aspirationsMessage={aspirationsMessage} onChange={onChange} />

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

type GoalFieldsProps = Pick<GoalFormProps, 'draft' | 'today' | 'aspirations' | 'aspirationsMessage' | 'onChange'>

function GoalFields({ draft, today, aspirations, aspirationsMessage, onChange }: GoalFieldsProps) {
  const labelId = useId()
  const lineId = useId()
  const newAspirationId = useId()
  const nowId = useId()
  const startId = useId()
  const deadlineId = useId()
  const deadlineNoteId = useId()
  const copy = goalTypeCopy(draft.type!)
  const deadlineProblem = deadlineNote(draft, today)
  const startDate = draft.startDate || today

  return (
    <>
      <label htmlFor={labelId}>Goal</label>
      <input
        id={labelId}
        value={draft.label}
        placeholder={copy.examples.goal}
        autoComplete="off"
        required
        onChange={(event) => onChange({ label: event.target.value })}
      />

      <label htmlFor={lineId}>{copy.lineLabel}</label>
      <input
        id={lineId}
        value={draft.measurableLine}
        placeholder={copy.examples.line}
        autoComplete="off"
        required
        onChange={(event) => onChange({ measurableLine: event.target.value })}
      />

      <ChoiceChips
        legend="What’s this for?"
        choices={[...aspirations, { id: '', label: 'None' }, { id: NEW_ASPIRATION, label: '+ New aspiration' }]}
        value={draft.aspirationId}
        note={aspirationsMessage}
        onChange={(aspirationId) => onChange({ aspirationId })}
      />
      {draft.aspirationId === NEW_ASPIRATION && (
        <>
          <label htmlFor={newAspirationId}>Aspiration name</label>
          <input
            id={newAspirationId}
            value={draft.newAspirationName}
            placeholder="Be fit"
            autoComplete="off"
            required
            onChange={(event) => onChange({ newAspirationName: event.target.value })}
          />
        </>
      )}

      {copy.nowLabel && (
        <>
          <label htmlFor={nowId}>{copy.nowLabel}</label>
          <input
            id={nowId}
            value={draft.baseline}
            placeholder={copy.examples.now}
            autoComplete="off"
            onChange={(event) => onChange({ baseline: event.target.value })}
          />
        </>
      )}

      {draft.type === 'building' && (
        <fieldset className="task-form-placement target-fieldset">
          <legend>Weekly target</legend>
          <TargetFields
            draft={draft.target}
            unitExample={copy.examples.unit}
            onChange={(changes) => onChange({ target: { ...draft.target, ...changes } })}
          />
        </fieldset>
      )}

      {draft.type === 'quitting' && (
        <>
          <label htmlFor={startId}>Start date</label>
          <input id={startId} type="date" value={startDate} onChange={(event) => onChange({ startDate: event.target.value })} />
        </>
      )}

      <label htmlFor={deadlineId}>Deadline (optional)</label>
      <input
        id={deadlineId}
        type="date"
        value={draft.deadline}
        min={draft.type === 'quitting' ? startDate : today}
        aria-describedby={deadlineProblem ? deadlineNoteId : undefined}
        onChange={(event) => onChange({ deadline: event.target.value })}
      />
      {deadlineProblem && (
        <p id={deadlineNoteId} className="edit-form-note">
          {deadlineProblem}
        </p>
      )}
    </>
  )
}
