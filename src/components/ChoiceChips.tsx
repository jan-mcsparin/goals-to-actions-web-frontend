import { useId } from 'react'
import type { Choice } from '../domain/add.ts'
import './ChoiceChips.css'

type ChoiceChipsProps = {
  legend: string
  // In the order shown; None is ''.
  choices: Choice[]
  value: string
  onChange: (id: string) => void
  note?: string
}

// One choice among a few, as chips that wrap (#117): native radios inside labels, so the
// legend names them and arrow keys move the choice. A choice's detail tells apart two that
// share a label.
export function ChoiceChips({ legend, choices, value, onChange, note }: ChoiceChipsProps) {
  const name = useId()
  const noteId = useId()

  return (
    <fieldset className="choice-chips" aria-describedby={note ? noteId : undefined}>
      <legend>{legend}</legend>
      <div className="choice-chips-list">
        {choices.map((choice) => (
          <label key={choice.id}>
            <input type="radio" name={name} value={choice.id} checked={value === choice.id} onChange={() => onChange(choice.id)} />
            <span>{choice.label}</span>
            {choice.detail && <span className="choice-chips-detail">{choice.detail}</span>}
          </label>
        ))}
      </div>
      {note && (
        <p id={noteId} className="edit-form-note">
          {note}
        </p>
      )}
    </fieldset>
  )
}
