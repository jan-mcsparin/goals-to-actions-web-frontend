import { useId, useState } from 'react'
import type { Task, TimeOfDay } from '../api/types.ts'
import { draftOf, type Draft, type SheetOffer } from '../domain/taskSheet.ts'
import { orderLine } from '../domain/steps.ts'
import { isDone } from '../domain/tasks.ts'
import './editForm.css'
import './segments.css'
import './sheet.css'
import './TaskSheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type TaskSheetProps = {
  open: boolean
  task?: Task
  offer?: SheetOffer
  onTick: () => void
  onSave: (draft: Draft) => void
  // None where nothing can be swapped, as on a goal's page.
  onSwap?: (bankTask: Task) => void
  onDrop: () => void
  onDelete: () => void
  // Opens the goal it came from.
  onOpenGoal?: (goalId: string) => void
  // A step's Order ↑ ↓, which acts at once; the line says why it didn't (spec 113).
  onReorder?: (direction: 'up' | 'down') => void
  orderMessage?: string
  onClose: () => void
}

const WHEN_COLUMNS: Record<number, string> = { 1: 'is-one', 2: 'is-two', 3: 'is-three' }

export const LATER_LINE = 'It waits on the goal until you put it in a week or on a day.'

// One sheet for every task (spec 112): the circle, the name, where it came from, When, Swap,
// Not this time or Not doing it, Delete, and Save. What it offers comes from domain/taskSheet.ts.
export function TaskSheet({ open, task, offer, onClose, ...actions }: TaskSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const headingId = useId()

  return (
    <dialog ref={dialog} className="sheet task-sheet" aria-labelledby={headingId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={headingId} className="task-sheet-heading">
          {offer?.heading}
        </h2>
        <button type="button" className="sheet-close" onClick={onClose}>
          Cancel
        </button>
      </header>
      {open && task && offer && <TaskForm key={task.id} task={task} offer={offer} {...actions} />}
    </dialog>
  )
}

type TaskFormProps = Omit<TaskSheetProps, 'open' | 'task' | 'offer' | 'onClose'> & { task: Task; offer: SheetOffer }

function TaskForm({ task, offer, onTick, onSave, onSwap, onDrop, onDelete, onOpenGoal, onReorder, orderMessage }: TaskFormProps) {
  const [draft, setDraft] = useState(() => draftOf(task))
  const [swapping, setSwapping] = useState(false)
  const ids = { title: useId(), day: useId(), time: useId(), kind: useId(), due: useId(), when: useId() }
  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(task)) && draft.title.trim() !== ''
  const update = (fields: Partial<Draft>) => setDraft((before) => ({ ...before, ...fields }))
  const done = isDone(task)
  const choices = 1 + (offer.when?.bank ? 1 : 0) + (offer.when?.later ? 1 : 0)

  return (
    <form
      className="edit-form task-sheet-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (changed) onSave(draft)
      }}
    >
      <div className="task-sheet-name">
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={task.title}
          className={offer.canTick ? 'task-tick' : 'task-tick is-later'}
          disabled={!offer.canTick}
          onClick={onTick}
        >
          <span className="task-check" aria-hidden="true" />
        </button>
        <input
          id={ids.title}
          aria-label="Name"
          value={draft.title}
          maxLength={200}
          readOnly={!offer.editable}
          onChange={(event) => update({ title: event.target.value })}
        />
      </div>

      {offer.from && onOpenGoal && (
        <button type="button" className="task-sheet-link" onClick={() => onOpenGoal(offer.from!.goalId)}>
          {`${offer.from.label} ›`}
        </button>
      )}
      {offer.note && <p className={offer.editable ? 'edit-form-note' : 'task-sheet-note'}>{offer.note}</p>}

      {offer.when && (
        <>
          <span id={ids.when} className="task-sheet-label">
            When
          </span>
          <div
            className={`task-form-when task-sheet-when ${WHEN_COLUMNS[choices]}`}
            role="radiogroup"
            aria-labelledby={ids.when}
          >
            <label>
              <input
                type="radio"
                name={ids.when}
                checked={draft.when === 'day'}
                onChange={() => update({ when: 'day', day: draft.day ?? offer.when!.min })}
              />
              On a day
            </label>
            {offer.when.bank && (
              <label>
                <input type="radio" name={ids.when} checked={draft.when === 'bank'} onChange={() => update({ when: 'bank' })} />
                In the bank
              </label>
            )}
            {offer.when.later && (
              <label>
                <input type="radio" name={ids.when} checked={draft.when === 'later'} onChange={() => update({ when: 'later' })} />
                Later
              </label>
            )}
          </div>
          {draft.when === 'day' ? (
            <div className="task-sheet-fields">
              <div>
                <label htmlFor={ids.day}>Day</label>
                <input
                  id={ids.day}
                  type="date"
                  value={draft.day ?? ''}
                  min={offer.when.min}
                  max={offer.when.max}
                  required
                  onChange={(event) => update({ day: event.target.value || null })}
                />
              </div>
              <TimeField ids={ids} time={draft.timeOfDay} onChange={(timeOfDay) => update({ timeOfDay })} />
            </div>
          ) : draft.when === 'later' ? (
            <p className="edit-form-note">{LATER_LINE}</p>
          ) : (
            <>
              <label htmlFor={ids.due}>Due by (optional)</label>
              <input
                id={ids.due}
                type="date"
                value={draft.dueDate ?? ''}
                onChange={(event) => update({ dueDate: event.target.value || null })}
              />
            </>
          )}
        </>
      )}

      {offer.order && onReorder && <OrderRow place={offer.order} message={orderMessage} onReorder={onReorder} />}

      {swapping && onSwap ? (
        <SwapList tasks={offer.swap} onPick={onSwap} />
      ) : (
        (offer.swap.length > 0 || offer.drop || offer.canDelete) && (
          <div className="task-sheet-actions">
            {offer.swap.length > 0 && onSwap && (
              <button type="button" className="task-sheet-link" onClick={() => setSwapping(true)}>
                Swap
              </button>
            )}
            {offer.drop && (
              <button type="button" className="task-sheet-link" onClick={onDrop}>
                {offer.drop}
              </button>
            )}
            {offer.canDelete && (
              <button type="button" className="task-sheet-link is-delete" onClick={onDelete}>
                Delete (made by mistake)
              </button>
            )}
          </div>
        )
      )}

      {offer.editable && (
        <button type="submit" className="edit-form-save task-sheet-save" disabled={!changed}>
          Save
        </button>
      )}
    </form>
  )
}

type OrderRowProps = { place: { place: number; of: number }; message?: string; onReorder: (direction: 'up' | 'down') => void }

// "4th of 5" with ↑ ↓, off at either end.
function OrderRow({ place, message, onReorder }: OrderRowProps) {
  return (
    <div className="task-sheet-order">
      <div>
        <span className="task-sheet-label">Order</span>
        <p>{orderLine(place)}</p>
      </div>
      <button type="button" aria-label="Move up" disabled={place.place === 1} onClick={() => onReorder('up')}>
        ↑
      </button>
      <button type="button" aria-label="Move down" disabled={place.place === place.of} onClick={() => onReorder('down')}>
        ↓
      </button>
      {message && (
        <p className="task-sheet-order-message" role="alert">
          {message}
        </p>
      )}
    </div>
  )
}

type TimeFieldProps = {
  ids: { time: string; kind: string }
  time: TimeOfDay | null
  onChange: (time: TimeOfDay | null) => void
}

// A time, by or at it (plan, decision 1). Cleared, there's none; a new one is "at".
function TimeField({ ids, time, onChange }: TimeFieldProps) {
  return (
    <div>
      <label htmlFor={ids.time}>Time (optional)</label>
      <div className="task-sheet-time">
        <select
          id={ids.kind}
          aria-label="By or at"
          value={time?.kind ?? 'at'}
          disabled={!time}
          onChange={(event) => time && onChange({ ...time, kind: event.target.value as TimeOfDay['kind'] })}
        >
          <option value="at">at</option>
          <option value="by">by</option>
        </select>
        <input
          id={ids.time}
          type="time"
          value={time?.time ?? ''}
          onChange={(event) => onChange(event.target.value ? { kind: time?.kind ?? 'at', time: event.target.value } : null)}
        />
      </div>
    </div>
  )
}

function SwapList({ tasks, onPick }: { tasks: Task[]; onPick: (task: Task) => void }) {
  return (
    <div className="task-sheet-swap">
      <p className="edit-form-note">Do one of these instead. This one goes back to the bank.</p>
      <ul>
        {tasks.map((task, index) => (
          <li key={task.id}>
            <button type="button" className="task-sheet-chip" autoFocus={index === 0} onClick={() => onPick(task)}>
              {task.title}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
