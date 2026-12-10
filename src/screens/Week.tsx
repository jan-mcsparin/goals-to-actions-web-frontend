import { useState, type ReactNode } from 'react'
import type { Task } from '../api/types.ts'
import { DeleteSheet } from '../components/DeleteSheet.tsx'
import { TaskSheet } from '../components/TaskSheet.tsx'
import { deleteTaskLine, dropTaskLine } from '../domain/deleting.ts'
import { Loading } from '../components/Loading.tsx'
import { ScreenMessage } from '../components/ScreenMessage.tsx'
import { CountsLine } from '../components/CountsLine.tsx'
import { WEEK_START_LINE, type StartStep } from '../domain/startStep.ts'
import { useWeekStart } from '../hooks/useStartStep.ts'
import { FullnessBar } from '../components/FullnessBar.tsx'
import { dayBarLabel, TYPICAL_WEEK, weekBarLabel, type DaySummary, type ProgressRow } from '../domain/week.ts'
import { useFleetingMessage } from '../hooks/useFleetingMessage.ts'
import { WrapUpSheet } from '../components/WrapUpSheet.tsx'
import { ReplanSheet } from '../components/ReplanSheet.tsx'
import { useWeek, type UseWeek } from '../hooks/useWeek.ts'
import '../components/progressBar.css'
import './Week.css'

type WeekProps = {
  today: string
  // The Monday of the week on show; none is this week.
  week?: string
  onShowWeek: (week?: string) => void
  onOpenDay: (date: string) => void
  // Opened from the week on show, so back returns to it.
  onOpenComingUp: (week?: string) => void
  // The task sheet's link to the goal a bank task came from.
  onOpenGoal?: (goalId: string) => void
  // A new account's pointer opens Add (#116).
  onStart: (step: StartStep) => void
}

export function Week({ today, week: shown, onShowWeek, onOpenDay, onOpenComingUp, onOpenGoal, onStart }: WeekProps) {
  const stepping = useWeek(today, shown, onShowWeek)
  const { start, offersNextWeek } = useWeekStart()
  // A week already planned stays a tap away; one with nothing recurring isn't offered (#147).
  const showNextWeek = offersNextWeek || stepping.nextWeekLink?.open === true
  const { week, message, messageDay, clearMessage, offerFor, save, deleting, removing, wrapUp, planNext, planning } = stepping
  const [wrapping, setWrapping] = useState(false)
  const [replanning, setReplanning] = useState(false)
  // Not while a new account's start line shows (#116): there's nothing recurring yet.
  const replan = start ? undefined : stepping.replan
  // The bank task whose sheet is open (spec 112).
  const [opened, setOpened] = useState<Task>()
  // With nothing loaded, the message is all there is, so it stays.
  const shownMessage = useFleetingMessage(message, { sticky: !week, onGone: clearMessage })

  const offer = opened && offerFor(opened)
  const dropping = removing.asking && offerFor(removing.asking)?.drop

  // Each of the sheet's actions closes it.
  function sheetAction(action: (task: Task) => void) {
    if (opened) action(opened)
    setOpened(undefined)
  }

  if (!week) {
    return (
      <main className="week" aria-busy={!message}>
        <WeekTop stepping={stepping} showNextWeek={showNextWeek} onOpenComingUp={() => onOpenComingUp(shown)} />
        {!message && <Loading />}
        <ScreenMessage message={shownMessage.shown} onDismiss={shownMessage.dismiss} />
      </main>
    )
  }

  return (
    <main className="week">
      <WeekTop stepping={stepping} showNextWeek={showNextWeek} onOpenComingUp={() => onOpenComingUp(shown)}>
        {week.counts && !start && (
          <>
            {week.countsLabel && <p className="week-counts-label">{week.countsLabel}</p>}
            <div className="week-fullness">
              <CountsLine counts={week.counts} />
              <FullnessBar counts={week.counts} against={TYPICAL_WEEK} size="week" label={weekBarLabel(week.counts)} />
            </div>
          </>
        )}
      </WeekTop>

      {start && (
        <p className="week-note week-start">
          {WEEK_START_LINE}
          <button type="button" className="week-start-link" onClick={() => onStart(start)}>
            {start.action}{' '}
            <span aria-hidden="true">›</span>
          </button>
        </p>
      )}

      {week.note && (
        <div className="week-note">
          <p>{week.note.text}</p>
          {week.note.canPlan && offersNextWeek && (
            <button type="button" className="week-plan" onClick={planNext} disabled={planning}>
              {planning ? 'Planning…' : 'Plan next week'}
            </button>
          )}
        </div>
      )}

      {week.progress.length > 0 && (
        <section className="week-section" aria-labelledby="week-progress">
          <h2 id="week-progress">Progress</h2>
          {week.progress.map((row) => (
            <GoalProgress key={row.goalId} row={row} />
          ))}
        </section>
      )}

      <section className="week-section" aria-labelledby="week-days">
        <h2 id="week-days">Days</h2>
        <ul className="week-days">
          {week.days.map((day) => (
            <DayRow key={day.date} day={day} onOpen={() => onOpenDay(day.date)} />
          ))}
        </ul>
      </section>

      {replan && (
        <div className="week-replan">
          <button type="button" className="week-wrap-up-link" onClick={() => setReplanning(true)}>
            {replan.link === 'thisWeek' ? 'Re-plan the rest of this week' : 'Re-plan next week'}
          </button>
        </div>
      )}

      {week.status !== 'notOpen' && (
        <section className="week-section" aria-labelledby="week-bank">
          <h2 id="week-bank">{week.bank.length ? `Bank · ${week.bank.length} not on a day` : 'Bank'}</h2>
          {week.bank.length === 0 ? (
            <p className="week-bank-note">Nothing in the bank.</p>
          ) : week.status === 'closed' ? (
            // The week has passed: there's no day left to put these on.
            <ul className="week-bank">
              {week.bank.map((task) => (
                <li key={task.id} className="week-chip" data-past="true">
                  {task.title}
                </li>
              ))}
            </ul>
          ) : (
            <>
              <ul className="week-bank">
                {week.bank.map((task) => (
                  <li key={task.id}>
                    <button type="button" className="week-chip" onClick={() => setOpened(task)}>
                      {task.title}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="week-bank-note">Tap to put on a day.</p>
            </>
          )}
        </section>
      )}

      {wrapUp && (
        <div className="week-wrap-up">
          <button type="button" className="week-wrap-up-link" onClick={() => setWrapping(true)}>
            Wrap up this week
          </button>
          <p>Whenever you like. If you don't, it closes on its own when Sunday ends.</p>
        </div>
      )}

      <WrapUpSheet
        open={wrapping && wrapUp !== undefined}
        lines={wrapUp?.lines ?? []}
        onConfirm={() => {
          setWrapping(false)
          wrapUp?.confirm()
        }}
        onClose={() => setWrapping(false)}
      />

      {replan && (
        <ReplanSheet
          open={replanning}
          link={replan.link}
          offersToday={replan.offersToday}
          onReplan={(includeToday) => {
            setReplanning(false)
            replan.send(includeToday)
          }}
          onClose={() => setReplanning(false)}
        />
      )}

      <TaskSheet
        open={offer !== undefined}
        task={opened}
        offer={offer}
        onTick={() => setOpened(undefined)}
        onSave={(draft) => sheetAction((task) => save(task, draft))}
        onSwap={() => setOpened(undefined)}
        onDrop={() => sheetAction(removing.ask)}
        onDelete={() => sheetAction(deleting.ask)}
        onOpenGoal={onOpenGoal}
        onClose={() => setOpened(undefined)}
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

      <ScreenMessage
        message={shownMessage.shown}
        onTap={stepping.undoReplan ?? (messageDay ? () => onOpenDay(messageDay) : undefined)}
        onDismiss={shownMessage.dismiss} />
    </main>
  )
}

type WeekTopProps = { stepping: UseWeek; showNextWeek: boolean; onOpenComingUp: () => void; children?: ReactNode }

// The pinned top: ‹ the week's title ›, its range, the way back to this week or on to next
// week, and Coming up. A new account isn't offered next week (#116).
function WeekTop({ stepping, showNextWeek, onOpenComingUp, children }: WeekTopProps) {
  const { title, range, canGoBack, canGoForward, step, toThisWeek, nextWeekLink } = stepping
  return (
    <header className="screen-top week-header">
      <div className="week-title-row">
        <button
          type="button"
          className="week-arrow"
          aria-label="Previous week"
          disabled={!canGoBack}
          onClick={() => step(-1)}
        >
          ‹
        </button>
        <h1>{title}</h1>
        <button
          type="button"
          className="week-arrow"
          aria-label="Next week"
          disabled={!canGoForward}
          onClick={() => step(1)}
        >
          ›
        </button>
      </div>
      <p className="week-range">{range}</p>
      {children}
      <div className="week-links">
        {toThisWeek && (
          <button type="button" className="week-link" onClick={toThisWeek}>
            This week
          </button>
        )}
        {nextWeekLink && showNextWeek && (
          <button type="button" className="week-link" onClick={nextWeekLink.show}>
            {nextWeekLink.label} ›
          </button>
        )}
        <button type="button" className="week-link week-link-coming-up" onClick={onOpenComingUp}>
          Coming up ›
        </button>
      </div>
    </header>
  )
}

function GoalProgress({ row }: { row: ProgressRow }) {
  const titleId = `progress-${row.goalId}`
  return (
    <div className="week-goal">
      <div className="week-goal-line">
        <span id={titleId}>{row.title}</span>
        <span className="week-goal-count">{row.count}</span>
      </div>
      <progress
        className="progress-bar"
        value={Math.min(row.done, row.target)}
        max={row.target}
        aria-labelledby={titleId}
      />
      {row.pacing && <p className="week-goal-pacing">{row.pacing}</p>}
    </div>
  )
}

function DayRow({ day, onOpen }: { day: DaySummary; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        className="week-day"
        aria-current={day.isToday ? 'date' : undefined}
        data-past={day.isPast}
        onClick={onOpen}
      >
        <span className="week-day-name">{day.weekday}</span>
        <span className="week-day-summary">{day.summary}</span>
        {day.allDone ? <span className="week-day-mark">done</span> : day.full && <span className="week-day-mark">Full</span>}
        {day.fullness && (
          <FullnessBar
            counts={day.fullness.counts}
            against={day.fullness.cap}
            size="day"
            label={dayBarLabel(day.fullness.counts, day.fullness.cap)}
          />
        )}
      </button>
    </li>
  )
}
