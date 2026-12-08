// Keep life running: what has to happen, under no goal. A recurring item opens to be edited, and
// a task opens the task sheet (M9), as on Week's bank.
import { useState } from 'react'
import { Loading } from '../components/Loading.tsx'
import { BackLink } from '../components/BackLink.tsx'
import { DeleteSheet } from '../components/DeleteSheet.tsx'
import { RecurringEditSheet } from '../components/RecurringEditSheet.tsx'
import { ScreenMessage } from '../components/ScreenMessage.tsx'
import { TaskSheet } from '../components/TaskSheet.tsx'
import type { Task } from '../api/types.ts'
import { deleteTaskLine, dropTaskLine } from '../domain/deleting.ts'
import { useFleetingMessage } from '../hooks/useFleetingMessage.ts'
import { useRecurringEdit } from '../hooks/useRecurringEdit.ts'
import { useUpkeep } from '../hooks/useUpkeep.ts'
import './Upkeep.css'

type UpkeepProps = {
  today: string
  onBack: () => void
  // + Add recurring: the Add sheet's Recurring tab, under no aspiration (M9).
  onAddRecurring: () => void
  // A message naming a day opens it when tapped (L6).
  onOpenDay?: (date: string) => void
}

export function Upkeep({ today, onBack, onAddRecurring, onOpenDay }: UpkeepProps) {
  const { view, message, messageDay, clearMessage, recurringItems, reload, sheetFor, toggleDone, save, dropping, deleting } =
    useUpkeep(today)
  // The task whose sheet is open, by id, so it follows the queue's changes.
  const [openedId, setOpenedId] = useState<string>()
  const opened = openedId === undefined ? undefined : sheetFor(openedId)
  const recurringEdit = useRecurringEdit(recurringItems, reload)
  // The sheet's actions close it first, as on Today and Week.
  function fromSheet(act: (task: Task) => void) {
    const task = opened?.task
    setOpenedId(undefined)
    if (task) act(task)
  }

  // With nothing loaded, the message is all there is, so it stays.
  const shownMessage = useFleetingMessage(message, { sticky: !view, onGone: clearMessage })

  return (
    <main className="upkeep" aria-busy={!view && !message}>
      <header className="screen-top">
        <BackLink to="Aspirations" onBack={onBack} />
        <h1 className="screen-title">Keep life running</h1>
        <p className="upkeep-note">The things that have to happen, under no goal.</p>
      </header>

      {!view && !message && <Loading />}

      {view && (
        <>
          <section className="upkeep-section" aria-labelledby="upkeep-recurring">
            <h2 id="upkeep-recurring">Recurring</h2>
            {view.recurring.length === 0 ? (
              <p className="upkeep-note">No recurring items.</p>
            ) : (
              <ul className="upkeep-list">
                {view.recurring.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="upkeep-row" onClick={() => recurringEdit.open(item.id)}>
                      <span className="upkeep-title">{item.name}</span>
                      <span className="upkeep-detail">{item.repeat}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="upkeep-add" onClick={onAddRecurring}>
              + Add recurring
            </button>
          </section>

          <section className="upkeep-section" aria-labelledby="upkeep-todo">
            <h2 id="upkeep-todo">To do</h2>
            {view.todo.length === 0 ? (
              <p className="upkeep-note">Nothing waiting.</p>
            ) : (
              <ul className="upkeep-list">
                {view.todo.map((row) => (
                  <li key={row.taskId}>
                    <button type="button" className="upkeep-row" onClick={() => setOpenedId(row.taskId)}>
                      <span className="upkeep-title">{row.title}</span>
                      <span className="upkeep-detail">{row.due ? `${row.where} · ${row.due}` : row.where}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <ScreenMessage
        message={shownMessage.shown}
        onTap={messageDay && onOpenDay ? () => onOpenDay(messageDay) : undefined}
        onDismiss={shownMessage.dismiss}
      />
      <RecurringEditSheet edit={recurringEdit} />
      <TaskSheet
        open={opened !== undefined}
        task={opened?.task}
        offer={opened?.offer}
        onTick={() => fromSheet(toggleDone)}
        onSave={(draft) => fromSheet((task) => save(task, draft))}
        onDrop={() => fromSheet(dropping.ask)}
        onDelete={() => fromSheet(deleting.ask)}
        onClose={() => setOpenedId(undefined)}
      />
      <DeleteSheet
        open={dropping.asking !== undefined}
        question={dropping.asking ? dropTaskLine(dropping.asking.title, 'Not doing it') : ''}
        confirmLabel="Not doing it"
        onDelete={() => void dropping.confirm()}
        onClose={dropping.cancel}
      />
      <DeleteSheet
        open={deleting.asking !== undefined}
        question={deleting.asking ? deleteTaskLine(deleting.asking.title) : ''}
        onDelete={() => void deleting.confirm()}
        onClose={deleting.cancel}
      />
    </main>
  )
}
