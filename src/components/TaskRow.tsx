import type { TaskRow as TaskRowData } from '../domain/today.ts'
import './TaskRow.css'
import './taskText.css'
import { canTickLate, isDone } from '../domain/tasks'

type TaskRowProps = {
  row: TaskRowData
  onToggle: () => void
  // Opens the task sheet (spec 112). Left out where a row only shows.
  onOpen?: () => void
  // False on a day that hasn't come, or in a week not yet open: a dashed circle that can't tick.
  canCheck?: boolean
  // A done task under an amount target: opens its value (#32).
  onLogValue?: () => void
}

// The circle checks the task off (and undoes it); the name opens the task sheet, so tapping a
// name never checks anything off (spec 112). On a past day, a line under the title says how the
// task ended with its week (spec 081); one dropped since has no circle. A done task under an
// amount target has a small button of its own for its value (#32).
export function TaskRow({ row, onToggle, onOpen, canCheck = true, onLogValue }: TaskRowProps) {
  const { task, timeLabel, subline, outcome, value } = row
  const done = isDone(task)
  const titleId = `task-${task.id}-title`
  const timeId = `task-${task.id}-time`
  const sublineId = `task-${task.id}-subline`
  const outcomeId = `task-${task.id}-outcome`
  const describedBy = [timeLabel && timeId, subline && sublineId, outcome && outcomeId].filter(Boolean).join(' ')
  const tickable = canTickLate(task)

  return (
    <li className={done ? 'task-item is-done' : 'task-item'}>
      <button
        id={`task-${task.id}`}
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-labelledby={titleId}
        aria-describedby={describedBy || undefined}
        className={!tickable ? 'task-tick is-gone' : canCheck ? 'task-tick' : 'task-tick is-later'}
        disabled={!canCheck || !tickable}
        onClick={onToggle}
      >
        <span className="task-check" aria-hidden="true" />
      </button>
      <button
        type="button"
        className="task-row"
        aria-haspopup="dialog"
        aria-labelledby={titleId}
        aria-describedby={describedBy || undefined}
        disabled={!onOpen}
        onClick={onOpen}
      >
        <span className="task-text">
          <span id={titleId} className="task-title">
            {task.title}
          </span>
          {subline && (
            <span id={sublineId} className="task-subline">
              {subline}
            </span>
          )}
          {outcome && (
            <span id={outcomeId} className="task-subline">
              {outcome}
            </span>
          )}
        </span>
        {timeLabel && (
          <span id={timeId} className="task-time">
            {timeLabel}
          </span>
        )}
      </button>
      {value && onLogValue && (
        <button
          type="button"
          className={value.logged === null ? 'task-value is-empty' : 'task-value'}
          aria-label={value.logged === null ? `${value.label} to ${task.title}` : `Change ${value.label} for ${task.title}`}
          onClick={onLogValue}
        >
          {value.label}
        </button>
      )}
    </li>
  )
}
