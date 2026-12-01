import { useId, useState } from 'react'
import { parsedValue, unitLabel } from '../domain/targets.ts'
import './editForm.css'
import './sheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type ValueSheetProps = {
  open: boolean
  taskTitle?: string
  unit?: string
  // What's logged now, if anything.
  initial?: number | null
  // null when the field is left empty: no value.
  onSave: (value: number | null) => void
  onClose: () => void
}

// One field, skippable: a value logged on a done task under an amount target (#32).
export function ValueSheet({ open, taskTitle, unit, initial, onSave, onClose }: ValueSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>{taskTitle}</h2>
      </header>
      {open && unit && <ValueForm unit={unit} initial={initial ?? null} onSave={onSave} onCancel={onClose} />}
    </dialog>
  )
}

type ValueFormProps = {
  unit: string
  initial: number | null
  onSave: (value: number | null) => void
  onCancel: () => void
}

function ValueForm({ unit, initial, onSave, onCancel }: ValueFormProps) {
  const [text, setText] = useState(initial === null ? '' : String(initial))
  const fieldId = useId()
  const value = parsedValue(text)
  const canSave = value !== undefined

  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (value !== undefined) onSave(value)
      }}
    >
      <label htmlFor={fieldId}>{unitLabel(unit)}</label>
      <input id={fieldId} value={text} inputMode="decimal" autoComplete="off" onChange={(event) => setText(event.target.value)} />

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
