import { useEffect, useId, useRef } from 'react'
import type { AspirationDraft } from '../domain/add.ts'
import './editForm.css'

type AspirationFormProps = {
  draft: AspirationDraft
  canSave: boolean
  message?: string
  onChange: (changes: Partial<AspirationDraft>) => void
  onSave: () => void
}

// What an aspiration is, under the fields (#117).
export const ASPIRATION_LINE = 'Who you want to be, or what you want your life to have. You’ll add goals under it next.'

// The Add sheet's Aspiration tab. Only the name is required; it saves without
// a why, and nothing asks for one later. Focus stays on the tab, so no
// keyboard comes up until the person taps a field.
export function AspirationForm({ draft, canSave, message, onChange, onSave }: AspirationFormProps) {
  const nameId = useId()
  const whyId = useId()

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
        placeholder="Be fit"
        autoComplete="off"
        required
        onChange={(event) => onChange({ name: event.target.value })}
      />

      <label htmlFor={whyId}>What would this give you? (optional)</label>
      <textarea
        id={whyId}
        rows={3}
        value={draft.why}
        placeholder="Keep up with my kids, and ski for decades"
        onChange={(event) => onChange({ why: event.target.value })}
      />
      <p className="edit-form-note">{ASPIRATION_LINE}</p>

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
    </form>
  )
}

type AspirationSavedProps = {
  name: string
  onAddGoal: () => void
  onDone: () => void
}

// After an aspiration saves, the sheet stays open to offer its first goal.
export function AspirationSaved({ name, onAddGoal, onDone }: AspirationSavedProps) {
  const addGoal = useRef<HTMLButtonElement>(null)

  // The Save button has gone; focus lands on the next step instead.
  useEffect(() => {
    addGoal.current?.focus()
  }, [])

  return (
    <div className="edit-form">
      <p className="aspiration-saved" role="status">
        <strong>{name}</strong> is saved.
      </p>
      <p className="sheet-note">Next, a goal: something you can measure on the way there.</p>
      <div className="edit-form-actions">
        <button type="button" className="edit-form-cancel" onClick={onDone}>
          Done
        </button>
        <button ref={addGoal} type="button" className="edit-form-save" onClick={onAddGoal}>
          Add a goal for this
        </button>
      </div>
    </div>
  )
}
