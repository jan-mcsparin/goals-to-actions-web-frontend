import { useEffect, useRef, useState } from 'react'
import { BankSheet } from '../components/BankSheet.tsx'
import { DayPickerSheet } from '../components/DayPickerSheet.tsx'
import { DeleteSheet } from '../components/DeleteSheet.tsx'
import { QuitDayRow } from '../components/QuitDayRow.tsx'
import { StillMattersCard } from '../components/StillMattersCard.tsx'
import { Loading } from '../components/Loading.tsx'
import { ScreenMessage } from '../components/ScreenMessage.tsx'
import { StartCard } from '../components/StartCard.tsx'
import type { StartStep } from '../domain/startStep.ts'
import { TaskRow } from '../components/TaskRow.tsx'
import { TaskSheet } from '../components/TaskSheet.tsx'
import { ValueSheet } from '../components/ValueSheet.tsx'
import { ViewToggle, type ViewOption } from '../components/ViewToggle.tsx'
import type { TodayViewMode } from '../storage/viewPreference.ts'
import '../components/progressBar.css'
import type { Task } from '../api/types.ts'
import { deleteTaskLine, dropTaskLine } from '../domain/deleting.ts'
import type { NotOpenDay } from '../domain/notOpenDay.ts'
import type { Section, TaskRow as TaskRowData } from '../domain/today.ts'
import { useDay, type StillMattersAsk } from '../hooks/useDay.ts'
import { useStartStep } from '../hooks/useStartStep.ts'
import { useFleetingMessage } from '../hooks/useFleetingMessage.ts'
import './Day.css'

type DayProps = {
  date: string
  today: string
  onBack?: () => void
  // Names where back goes when it isn't the day's week: "Coming up".
  backLabel?: string
  // Today only: its last line opens Coming up.
  onOpenComingUp?: () => void
  // Not signed in: the banner or sheet counts the changes waiting, so Today doesn't too.
  signedOut?: boolean
  // The task sheet's link to the goal a task came from.
  onOpenGoal?: (goalId: string) => void
  // Today only: a new account's start card opens Add (#116).
  onStart?: (step: StartStep) => void
  // A message naming another day opens it when tapped (L6).
  onOpenDay?: (date: string) => void
}

export function Day({ date, today, onBack, backLabel, onOpenComingUp, signedOut, onOpenGoal, onStart, onOpenDay }: DayProps) {
  const {
    heading,
    weekTitle,
    day,
    asking,
    waiting,
    comingUp,
    message,
    messageDay,
    clearMessage,
    view,
    setView,
    toggleDone,
    logValue,
    bankRows,
    pull,
    offerFor,
    save,
    swapWith,
    deleting,
    removing,
    answerQuitDay,
    clearQuitDay,
    rateUrge,
  } = useDay(date, today, { signedOut })
  // With nothing loaded, the message is all there is, so it stays.
  const shownMessage = useFleetingMessage(message, { sticky: !day, onGone: clearMessage })
  const openNamedDay = messageDay && messageDay !== date && onOpenDay ? () => onOpenDay(messageDay) : undefined
  const [pulling, setPulling] = useState(false)
  const [logging, setLogging] = useState<TaskRowData>()
  const [rescheduling, setRescheduling] = useState<StillMattersAsk>()
  // The task whose sheet is open (spec 112).
  const [opened, setOpened] = useState<Task>()
  const focusAfterSwap = useRef<string>(undefined)

  // After a swap the button that opened the sheet is gone, so focus goes to
  // the task that took its place (TaskRow's id is `task-<id>`). This runs
  // after the children's effects, including the sheet closing, which would
  // otherwise move focus itself.
  useEffect(() => {
    if (!focusAfterSwap.current) return
    document.getElementById(`task-${focusAfterSwap.current}`)?.focus()
    focusAfterSwap.current = undefined
  })

  function pickFromBank(bankTaskId: string) {
    pull(bankTaskId)
    setPulling(false)
  }

  // Each of the sheet's actions closes it.
  function fromSheet(action: (task: Task) => void) {
    return () => {
      if (opened) action(opened)
      setOpened(undefined)
    }
  }

  if (!day) {
    return (
      <main className="today" aria-busy={!message}>
        <DayTop heading={heading} weekTitle={backLabel ?? weekTitle} onBack={onBack} />
        {!message && <Loading />}
        <ScreenMessage message={shownMessage.shown} onDismiss={shownMessage.dismiss} />
      </main>
    )
  }

  const { isToday, canPlace, canCheckOff, isPast, progress, sections, quitRows, notOpen, note } = day
  const isEmpty = progress.total === 0
  const emptyLine = isToday ? 'Nothing planned today. The day is yours.' : 'Nothing planned. The day is yours.'
  const offer = opened && offerFor(opened)
  const dropping = removing.asking && offerFor(removing.asking)?.drop

  return (
    <main className="today" data-view={view}>
      <DayTop
        heading={heading}
        weekTitle={backLabel ?? weekTitle}
        onBack={onBack}
        progress={isEmpty || notOpen ? undefined : { ...progress, label: isToday ? 'Done today' : 'Done this day' }}
      />

      {onStart && <TodayStart onStart={onStart} />}

      {waiting && <p className="today-waiting">{waiting}</p>}

      {asking.map((ask) => (
        <StillMattersCard
          key={ask.task.id}
          title={ask.task.title}
          onKeep={ask.keep}
          onReschedule={() => setRescheduling(ask)}
          onDrop={ask.drop}
          onNotNow={ask.notNow}
        />
      ))}

      {isPast && <p className="today-note">This day has passed. You can still tick off what you did.</p>}

      {note && <p className="today-note">{note}</p>}

      {!notOpen && !isEmpty && <ViewToggle label="View" view={view} options={DAY_VIEWS} onChange={setView} />}

      {notOpen ? (
        <NotOpenDayBody day={notOpen} onOpen={setOpened} />
      ) : isEmpty ? (
        <p className="today-empty">{emptyLine}</p>
      ) : (
        sections.map((section) => (
          <TaskGroup
            key={section.id}
            section={section}
            doneLabel={isToday ? 'done today' : 'done this day'}
            canCheck={canCheckOff}
            onToggle={toggleDone}
            onLogValue={setLogging}
            onOpen={setOpened}
          />
        ))
      )}

      {quitRows.length > 0 && (
        <div className="today-quit">
          {quitRows.map((row) => (
            <QuitDayRow
              key={row.goalId}
              label={row.label}
              answer={row.answer}
              answerLabel={row.answerLabel}
              urge={row.urge}
              onAnswer={(held) => answerQuitDay(row.goalId, held)}
              onClear={() => clearQuitDay(row.goalId)}
              onRate={(level) => rateUrge(row.goalId, level)}
            />
          ))}
        </div>
      )}

      {!notOpen && !isEmpty && (
        <section className="today-free-time" aria-labelledby="free-time">
          <h2 id="free-time">Free time</h2>
          <p className="today-free">The rest is yours.</p>
        </section>
      )}

      {canPlace && (
        <button type="button" className="today-pull" onClick={() => setPulling(true)}>
          Pull from bank
        </button>
      )}

      {comingUp && onOpenComingUp && (
        <button type="button" className="today-coming-up" onClick={onOpenComingUp}>
          {`${comingUp} ›`}
        </button>
      )}

      <ValueSheet
        open={logging !== undefined}
        taskTitle={logging?.task.title}
        unit={logging?.value?.unit}
        initial={logging?.value?.logged}
        onSave={(value) => {
          if (logging) logValue(logging.task.id, value)
          setLogging(undefined)
        }}
        onClose={() => setLogging(undefined)}
      />

      <BankSheet
        open={pulling}
        title="Pull from bank"
        rows={bankRows}
        onPick={pickFromBank}
        onClose={() => setPulling(false)}
      />

      <TaskSheet
        open={offer !== undefined}
        task={opened}
        offer={offer}
        onTick={fromSheet((task) => toggleDone(task.id))}
        onSave={(draft) => fromSheet((task) => save(task, draft))()}
        onSwap={(bankTask) =>
          fromSheet((task) => {
            swapWith(task, bankTask)
            focusAfterSwap.current = bankTask.id
          })()
        }
        onDrop={fromSheet(removing.ask)}
        onDelete={fromSheet(deleting.ask)}
        onOpenGoal={onOpenGoal}
        onClose={() => setOpened(undefined)}
      />

      <DayPickerSheet
        open={rescheduling !== undefined}
        taskTitle={rescheduling?.task.title}
        days={rescheduling?.days ?? []}
        onPick={(picked) => {
          rescheduling?.reschedule(picked)
          setRescheduling(undefined)
        }}
        onClose={() => setRescheduling(undefined)}
      />

      <DeleteSheet
        open={removing.asking !== undefined}
        question={removing.asking && dropping ? dropTaskLine(removing.asking.title, dropping) : ''}
        confirmLabel={dropping ?? 'Not doing it'}
        onDelete={() => void removing.confirm()}
        onClose={removing.cancel}
      />

      <DeleteSheet
        open={deleting.asking !== undefined}
        question={deleting.asking ? deleteTaskLine(deleting.asking.title) : ''}
        onDelete={() => void deleting.confirm()}
        onClose={deleting.cancel}
      />

      <ScreenMessage message={shownMessage.shown} onTap={openNamedDay} onDismiss={shownMessage.dismiss} />
    </main>
  )
}

type NotOpenDayBodyProps = {
  day: NotOpenDay
  onOpen: (task: Task) => void
}

// What's set to the day, each opening its sheet, then what's known of it, read-only. No bank, so
// no Pull or Swap; nothing can be checked off before the week starts.
function NotOpenDayBody({ day, onOpen }: NotOpenDayBodyProps) {
  const { rows, alsoThatDay } = day
  return (
    <>
      {rows.length === 0 && alsoThatDay.length === 0 && <p className="today-empty">Nothing set yet</p>}
      {rows.length > 0 && (
        <ul className="task-list">
          {rows.map((row) => (
            <TaskRow
              key={row.task.id}
              row={row}
              canCheck={false}
              onToggle={() => {}}
              onOpen={() => onOpen(row.task)}
            />
          ))}
        </ul>
      )}
      {alsoThatDay.length > 0 && (
        <section className="today-group" aria-labelledby="also-that-day">
          <h2 id="also-that-day">Also that day</h2>
          <ul className="today-known">
            {alsoThatDay.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

type DayTopProps = {
  heading: string
  weekTitle: string
  onBack?: () => void
  // Left out while nothing has loaded, or nothing is planned.
  progress?: { done: number; total: number; label: string }
}

// The pinned top: the way back, the heading, and the count and bar.
function DayTop({ heading, weekTitle, onBack, progress }: DayTopProps) {
  return (
    <div className="screen-top today-top">
      {onBack && (
        <button type="button" className="today-back" aria-label={`Back to ${weekTitle}`} onClick={onBack}>
          {`‹ ${weekTitle}`}
        </button>
      )}
      <header className="today-header">
        <h1>{heading}</h1>
        {progress && <p className="today-count">{`${progress.done} of ${progress.total} done`}</p>}
      </header>
      {progress && (
        <progress className="today-progress" value={progress.done} max={progress.total} aria-label={progress.label} />
      )}
    </div>
  )
}

// Its own component, so only Today reads the aspirations.
function TodayStart({ onStart }: { onStart: (step: StartStep) => void }) {
  const step = useStartStep()
  return step ? <StartCard step={step} onStart={onStart} /> : null
}

const DAY_VIEWS: ViewOption<TodayViewMode>[] = [
  { view: 'list', label: 'List' },
  { view: 'byGoal', label: 'By goal' },
]

type TaskGroupProps = {
  section: Section
  // Ends the card bar's label: "Be strong · Be fit done today".
  doneLabel: string
  canCheck: boolean
  onToggle: (taskId: string) => void
  onLogValue: (row: TaskRowData) => void
  // Opens the task's sheet (spec 112).
  onOpen: (task: Task) => void
}

function TaskGroup({ section, doneLabel, canCheck, onToggle, onLogValue, onOpen }: TaskGroupProps) {
  const headingId = `group-${section.id}`
  const name = section.title ? { 'aria-labelledby': headingId } : { 'aria-label': section.label }
  return (
    <section className="today-group" {...name}>
      {section.title && <h2 id={headingId}>{section.title}</h2>}
      {section.progress && (
        <progress
          className="progress-bar today-group-progress"
          value={section.progress.done}
          max={section.progress.total}
          aria-label={`${section.title} ${doneLabel}`}
        />
      )}
      <ul className="task-list">
        {section.rows.map((row) => (
          <TaskRow
            key={row.task.id}
            row={row}
            canCheck={canCheck}
            onToggle={() => onToggle(row.task.id)}
            onLogValue={() => onLogValue(row)}
            onOpen={() => onOpen(row.task)}
          />
        ))}
      </ul>
    </section>
  )
}
