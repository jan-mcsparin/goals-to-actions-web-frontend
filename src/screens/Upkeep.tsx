// Keep life running: what has to happen, under no goal. A recurring item opens to be edited;
// the tasks only show, and checking off and placing happen on Today and Week.
import { Loading } from '../components/Loading.tsx'
import { BackLink } from '../components/BackLink.tsx'
import { RecurringEditSheet } from '../components/RecurringEditSheet.tsx'
import { ScreenMessage } from '../components/ScreenMessage.tsx'
import { useFleetingMessage } from '../hooks/useFleetingMessage.ts'
import { useRecurringEdit } from '../hooks/useRecurringEdit.ts'
import { useUpkeep } from '../hooks/useUpkeep.ts'
import './Upkeep.css'

type UpkeepProps = {
  today: string
  onBack: () => void
  // + Add recurring: the Add sheet's Recurring tab, under no aspiration (M9).
  onAddRecurring: () => void
}

export function Upkeep({ today, onBack, onAddRecurring }: UpkeepProps) {
  const { view, message, clearMessage, recurringItems, reload } = useUpkeep(today)
  const recurringEdit = useRecurringEdit(recurringItems, reload)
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
                    <span className="upkeep-title">{row.title}</span>
                    <span className="upkeep-detail">{row.due ? `${row.where} · ${row.due}` : row.where}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <ScreenMessage message={shownMessage.shown} onDismiss={shownMessage.dismiss} />
      <RecurringEditSheet edit={recurringEdit} />
    </main>
  )
}
