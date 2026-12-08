import { useId } from 'react'
import type { TimeOfDay } from '../api/types.ts'
import './TimeField.css'

type TimeFieldProps = {
  time: TimeOfDay | null
  onChange: (time: TimeOfDay | null) => void
}

// A time, by or at it: the task sheet's and the Add sheet's one time control (#112, #117).
// Cleared, there's none; a new one is "at".
export function TimeField({ time, onChange }: TimeFieldProps) {
  const timeId = useId()

  return (
    <div className="time-field-group">
      <label htmlFor={timeId}>Time (optional)</label>
      <div className="time-field">
        <select
          aria-label="By or at"
          value={time?.kind ?? 'at'}
          disabled={!time}
          onChange={(event) => time && onChange({ ...time, kind: event.target.value as TimeOfDay['kind'] })}
        >
          <option value="at">at</option>
          <option value="by">by</option>
        </select>
        <input
          id={timeId}
          type="time"
          value={time?.time ?? ''}
          onChange={(event) => onChange(event.target.value ? { kind: time?.kind ?? 'at', time: event.target.value } : null)}
        />
      </div>
    </div>
  )
}
