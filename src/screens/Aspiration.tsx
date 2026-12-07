// One aspiration: its week, goals, recurring items, past goals and place in
// priority. A retired one shows what it has seen and offers Bring back.
import { useEffect, useState } from 'react'
import { Loading } from '../components/Loading.tsx'
import { AspirationEditSheet } from '../components/AspirationEditSheet.tsx'
import { DeleteSheet } from '../components/DeleteSheet.tsx'
import { deleteAspirationLine } from '../domain/deleting.ts'
import { BackLink } from '../components/BackLink.tsx'
import { RecurringEditSheet } from '../components/RecurringEditSheet.tsx'
import { RetireSheet } from '../components/RetireSheet.tsx'
import { ScreenMessage } from '../components/ScreenMessage.tsx'
import '../components/progressBar.css'
import type { ActivePage, GoalCard, PastGoalRow, RecurringRow, RetiredPage } from '../domain/aspiration.ts'
import { useAspiration } from '../hooks/useAspiration.ts'
import { useFleetingMessage } from '../hooks/useFleetingMessage.ts'
import { useRecurringEdit } from '../hooks/useRecurringEdit.ts'
import './Aspiration.css'

type AspirationProps = {
  aspirationId: string
  today: string
  onBack: () => void
  onOpenGoal: (goalId: string) => void
  onRetired: () => void
  // The Add sheet's Goal or Recurring tab, with this aspiration selected.
  onAddGoal: () => void
  onAddRecurring: () => void
}

// One sheet at a time, and only from a tap.
type OpenSheet = 'edit' | 'retire'

export function Aspiration({
  aspirationId,
  today,
  onBack,
  onOpenGoal,
  onRetired,
  onAddGoal,
  onAddRecurring,
}: AspirationProps) {
  const {
    page,
    editing,
    message,
    clearMessage,
    notFound,
    edit,
    retire,
    bringBack,
    move,
    deleting,
    deleted,
    recurringItems,
    reload,
  } = useAspiration(aspirationId, today)
  const recurringEdit = useRecurringEdit(recurringItems, reload)
  // With nothing loaded, the message is all there is, so it stays.
  const shownMessage = useFleetingMessage(message, { sticky: !page, onGone: clearMessage })
  const [sheet, setSheet] = useState<OpenSheet>()

  // Gone, or deleted here: back to the Aspirations tab.
  useEffect(() => {
    if (notFound || deleted) onBack()
  }, [notFound, deleted, onBack])

  function closeSheet() {
    setSheet(undefined)
  }

  return (
    <main className="aspiration" aria-busy={!page && !message}>
      <header className="screen-top">
        <div className="aspiration-top-row">
          <BackLink to="Aspirations" onBack={onBack} />
          <span className="aspiration-kind">Aspiration</span>
        </div>
        {page && (
          <>
            <h1 className="screen-title">{page.name}</h1>
            {page.why && <p className="aspiration-why">{page.why}</p>}
          </>
        )}
      </header>

      {!page && !message && <Loading />}

      {page?.kind === 'active' && (
        <Active
          page={page}
          onOpenGoal={onOpenGoal}
          onAddGoal={onAddGoal}
          onAddRecurring={onAddRecurring}
          onMove={move}
          onOpenSheet={setSheet}
          onOpenRecurring={recurringEdit.open}
        />
      )}
      {page?.kind === 'retired' && <Retired page={page} onOpenGoal={onOpenGoal} onBringBack={bringBack} />}

      <AspirationEditSheet
        open={sheet === 'edit'}
        initial={editing}
        onSave={(changes) => {
          edit(changes)
          closeSheet()
        }}
        onClose={() => closeSheet()}
        onDelete={() => {
          closeSheet()
          deleting.ask(aspirationId)
        }}
      />
      <DeleteSheet
        open={deleting.asking !== undefined}
        question={page ? deleteAspirationLine(page.name) : ''}
        onDelete={() => void deleting.confirm()}
        onClose={deleting.cancel}
      />
      {page?.kind === 'active' && (
        <RetireSheet
          open={sheet === 'retire'}
          name={page.name}
          historyLine={page.historyLine}
          onRetire={async (itsWork) => {
            closeSheet()
            if (await retire(itsWork)) onRetired()
          }}
          onClose={() => closeSheet()}
        />
      )}

      <ScreenMessage message={shownMessage.shown} onDismiss={shownMessage.dismiss} />
      <RecurringEditSheet edit={recurringEdit} />
    </main>
  )
}

type ActiveProps = {
  page: ActivePage
  onOpenGoal: (goalId: string) => void
  onAddGoal: () => void
  onAddRecurring: () => void
  onMove: (direction: 'up' | 'down') => void
  onOpenSheet: (sheet: OpenSheet) => void
  onOpenRecurring: (itemId: string) => void
}

function Active({ page, onOpenGoal, onAddGoal, onAddRecurring, onMove, onOpenSheet, onOpenRecurring }: ActiveProps) {
  return (
    <>
      {page.week && (
        <section className="aspiration-section" aria-labelledby="aspiration-week">
          <div className="aspiration-section-head">
            <h2 id="aspiration-week">This week</h2>
            <span>{page.week.label}</span>
          </div>
          <progress
            className="progress-bar"
            value={page.week.done}
            max={page.week.total}
            aria-label={`${page.name}, this week`}
          />
        </section>
      )}

      <section className="aspiration-section" aria-labelledby="aspiration-goals">
        <div className="aspiration-section-head">
          <h2 id="aspiration-goals">Goals</h2>
          <span>{page.activeGoalsLine}</span>
        </div>
        {page.goals.length > 0 ? (
          <GoalCards cards={page.goals} onOpenGoal={onOpenGoal} />
        ) : (
          <p className="aspiration-note">No goals yet.</p>
        )}
      </section>
      <button type="button" className="aspiration-action aspiration-add" onClick={onAddGoal}>
        + Add a goal for {page.name}
      </button>

      <RecurringSection rows={page.recurring} onOpen={onOpenRecurring} />
      <button type="button" className="aspiration-action aspiration-add" onClick={onAddRecurring}>
        + Add recurring
      </button>
      <PastGoals rows={page.pastGoals} onOpenGoal={onOpenGoal} />

      <section className="aspiration-section" aria-labelledby="aspiration-priority">
        <h2 id="aspiration-priority">Priority</h2>
        <div className="aspiration-priority">
          <div>
            <p className="aspiration-priority-line">{page.priority.line}</p>
            <p className="aspiration-note">{page.priority.hint}</p>
          </div>
          <div className="aspiration-moves">
            <button
              type="button"
              className="aspiration-move"
              aria-label="Move up"
              disabled={!page.priority.canMoveUp}
              onClick={() => onMove('up')}
            >
              ↑
            </button>
            <button
              type="button"
              className="aspiration-move"
              aria-label="Move down"
              disabled={!page.priority.canMoveDown}
              onClick={() => onMove('down')}
            >
              ↓
            </button>
          </div>
        </div>
      </section>

      <div className="aspiration-actions">
        <button type="button" className="aspiration-action" onClick={() => onOpenSheet('edit')}>
          Edit name and why
        </button>
        <button type="button" className="aspiration-action" onClick={() => onOpenSheet('retire')}>
          Retire
        </button>
      </div>
    </>
  )
}

type RetiredProps = {
  page: RetiredPage
  onOpenGoal: (goalId: string) => void
  onBringBack: () => void
}

function Retired({ page, onOpenGoal, onBringBack }: RetiredProps) {
  return (
    <>
      <p className="aspiration-note">{page.retiredLine}</p>

      {page.activeGoals.length > 0 && (
        <section className="aspiration-section" aria-labelledby="aspiration-active">
          <h2 id="aspiration-active">Kept going</h2>
          <GoalCards cards={page.activeGoals} onOpenGoal={onOpenGoal} />
        </section>
      )}

      {page.pausedGoals.length > 0 && (
        <section className="aspiration-section" aria-labelledby="aspiration-paused">
          <h2 id="aspiration-paused">Paused goals</h2>
          <GoalCards cards={page.pausedGoals} onOpenGoal={onOpenGoal} />
        </section>
      )}

      <RecurringSection rows={page.recurring} />
      <PastGoals rows={page.pastGoals} onOpenGoal={onOpenGoal} />

      <div className="aspiration-actions">
        <button type="button" className="aspiration-action" onClick={onBringBack}>
          Bring back
        </button>
      </div>
    </>
  )
}

function GoalCards({ cards, onOpenGoal }: { cards: GoalCard[]; onOpenGoal: (goalId: string) => void }) {
  return (
    <ul className="goal-cards">
      {cards.map((card) => (
        <li key={card.goalId}>
          <button type="button" className="goal-card" onClick={() => onOpenGoal(card.goalId)}>
            <span className="goal-card-top">
              <span className="goal-card-label">{card.label}</span>
              <span className="goal-card-progress">{card.progress}</span>
            </span>
            <span className="goal-card-line">{card.measurableLine}</span>
            <progress className="progress-bar" value={card.reached} max={card.total} aria-hidden="true" />
            {card.weekLine && <span className="goal-card-week">{card.weekLine}</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

// On an active aspiration each row opens its item; a retired one's only show (spec 076).
function RecurringSection({ rows, onOpen }: { rows: RecurringRow[]; onOpen?: (itemId: string) => void }) {
  if (rows.length === 0) return null
  return (
    <section className="aspiration-section" aria-labelledby="aspiration-recurring">
      <h2 id="aspiration-recurring">Recurring</h2>
      <ul className="aspiration-rows">
        {rows.map((row) => (
          <li key={row.itemId}>
            {onOpen ? (
              <button type="button" className="aspiration-row-button" onClick={() => onOpen(row.itemId)}>
                <RecurringRowText row={row} />
              </button>
            ) : (
              <RecurringRowText row={row} />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function RecurringRowText({ row }: { row: RecurringRow }) {
  return (
    <>
      <span>{row.name}</span>
      <span className="aspiration-row-detail">{row.paused ? 'Paused' : row.repeat}</span>
    </>
  )
}

function PastGoals({ rows, onOpenGoal }: { rows: PastGoalRow[]; onOpenGoal: (goalId: string) => void }) {
  if (rows.length === 0) return null
  return (
    <details className="aspiration-more">
      <summary>{`Past goals (${rows.length})`}</summary>
      <ul className="aspiration-rows">
        {rows.map((row) => (
          <li key={row.goalId}>
            <button type="button" className="aspiration-row-button" onClick={() => onOpenGoal(row.goalId)}>
              <span>{row.label}</span>
              <span className="aspiration-row-detail">{row.outcome}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
