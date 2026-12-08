import { useId } from 'react'
import type { TargetDraft, TargetKind } from '../domain/goalDetail.ts'
import { MOST_UNIT_LENGTH } from '../domain/targets.ts'
import './segments.css'
import './TargetFields.css'

type TargetFieldsProps = {
  draft: TargetDraft
  onChange: (changes: Partial<TargetDraft>) => void
  // The goal type's example unit, in place of the general one.
  unitExample?: string
}

const KINDS: { value: TargetKind; label: string }[] = [
  { value: 'count', label: 'Count' },
  { value: 'amount', label: 'Amount' },
]

// A weekly target's fields: Count asks how many a week and of what, side by side (#117); Amount
// asks for a total, its unit and how many sessions. Switching keeps what's typed. Shared by the
// Goal form and the target sheet.
export function TargetFields({ draft, onChange, unitExample }: TargetFieldsProps) {
  const kindName = useId()
  const sessionsId = useId()
  const amountId = useId()
  const unitId = useId()
  const isAmount = draft.kind === 'amount'

  const sessions = (
    <input
      id={sessionsId}
      value={draft.sessions}
      inputMode="numeric"
      placeholder={isAmount ? '4' : '3'}
      autoComplete="off"
      onChange={(event) => onChange({ sessions: event.target.value })}
    />
  )
  const unit = (
    <input
      id={unitId}
      value={draft.unit}
      placeholder={isAmount ? 'miles, minutes, pages…' : (unitExample ?? 'sessions, runs, pages…')}
      autoComplete="off"
      maxLength={MOST_UNIT_LENGTH}
      onChange={(event) => onChange({ unit: event.target.value })}
    />
  )

  return (
    <>
      {/* Native radios: arrow keys move the choice. */}
      <div className="task-form-when target-kind" role="radiogroup" aria-label="Kind of target">
        {KINDS.map((kind) => (
          <label key={kind.value}>
            <input
              type="radio"
              name={kindName}
              value={kind.value}
              checked={draft.kind === kind.value}
              onChange={() => onChange({ kind: kind.value })}
            />
            {kind.label}
          </label>
        ))}
      </div>

      {isAmount ? (
        <>
          <label htmlFor={amountId}>Total</label>
          <input
            id={amountId}
            value={draft.amount}
            inputMode="decimal"
            placeholder="25"
            autoComplete="off"
            onChange={(event) => onChange({ amount: event.target.value })}
          />
          <label htmlFor={unitId}>Unit</label>
          {unit}
          <label htmlFor={sessionsId}>Sessions</label>
          {sessions}
        </>
      ) : (
        <div className="target-count">
          <div>
            <label htmlFor={sessionsId}>How many a week</label>
            {sessions}
          </div>
          <div>
            <label htmlFor={unitId}>Of what</label>
            {unit}
          </div>
        </div>
      )}
    </>
  )
}
