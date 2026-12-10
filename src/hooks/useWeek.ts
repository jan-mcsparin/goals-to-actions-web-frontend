// Any week, ready to render: progress per goal, a line per day, and the bank. The current week
// and an open next week are drawn from the weeks the phone stored, then the fresh read, with the
// queue's changes replayed on top (ADR-010). Every other week is read when shown, online only.
// The arrows go back to the first week with rows and forward 12 weeks. A bank task opens the
// task sheet; its Save is queued and shows at once; planning next week and wrapping up need a
// connection, and their answers are kept. Rules come from domain/week.ts.
import { useMemo, useState } from 'react'
import { deleteTask, dropTask, getWeek, planNextWeek, replanWeek, undoReplan, wrapUpWeek } from '../api/client.ts'
import { RefusedError, SignedOutError } from '../api/errors.ts'
import { addDays, fromLocalDay, mondayOfDay, toLocalDay, weekAfter } from '../api/dates.ts'
import { newDeviceId } from '../api/ids.ts'
import { enqueue } from '../api/queue.ts'
import type { Move, Task, Week, WeekCounts } from '../api/types.ts'
import { REMOVE_FAILED } from '../domain/deleting.ts'
import { offersToday, replanLinkFor, replannedLine, type ReplanLink } from '../domain/replan.ts'
import type { Change } from '../domain/replay.ts'
import { changesFor, offers, type Draft, type SheetOffer } from '../domain/taskSheet.ts'
import {
  daySummaries,
  EXPECTED_COUNTS,
  firstDayOf,
  knownDaySummaries,
  nextWeekLinkLabel,
  weekLimits,
  weekProgress,
  weekRange,
  weekNote,
  weekTitle,
  type DaySummary,
  type WeekNote,
  wrapUpLines,
  type ProgressRow,
} from '../domain/week.ts'
import { markNextWeekOpen, storedCurrentAndNext } from '../storage/currentWeek.ts'
import { planStore } from '../storage/planStore.ts'
import { useDelete, type UseDelete } from './useDelete.ts'
import { useMessageDay } from './useMessageDay.ts'
import { useStoredWeeks, type WeeksRead } from './useStoredWeeks.ts'
import { isInBank } from '../domain/tasks'

const LOAD_FAILED = "Couldn't load this week. Try again in a moment."
const OTHER_FAILED = "Other weeks need a connection. They'll show once you're back online."
const WRAP_UP_FAILED = "Couldn't wrap up the week. Nothing changed."
const PLAN_OFFLINE = 'Planning next week needs a connection. Nothing changed.'
const PLAN_FAILED = "Couldn't plan next week. Nothing changed."
const REPLAN_OFFLINE = 'Re-planning needs a connection. Nothing changed.'
const REPLAN_FAILED = "Couldn't re-plan. Nothing changed."
const UNDONE = 'Back as it was.'
const UNDO_FAILED = "Couldn't undo that. Try Re-plan again or move things yourself."

export type WeekView = {
  // A week that hasn't opened shows only what's known; a closed one can't be placed on.
  status: Week['status']
  // None on a week stored before weeks were counted.
  counts?: WeekCounts
  progress: ProgressRow[]
  days: DaySummary[]
  bank: Task[]
  // Over the counts of a week that hasn't opened: they're what to expect.
  countsLabel?: string
  // Next week or a later one: what it holds so far, and whether it can be planned from here.
  note?: WeekNote
}

export type UseWeek = {
  // Known without loading, so they show even when the week can't load.
  title: string
  range: string
  week?: WeekView
  message?: string
  // The day the message names, if any, for tapping it open (L6).
  messageDay?: string
  // Lets the message go once it has gone from the screen, so the same text set
  // again shows again.
  clearMessage: () => void
  canGoBack: boolean
  canGoForward: boolean
  // Back or forward a week.
  step: (weeks: -1 | 1) => void
  // Shown when the week on show isn't this one.
  toThisWeek?: () => void
  // On this week: the way to next week, "Plan next week" until it's planned (spec 118).
  nextWeekLink?: { label: string; open: boolean; show: () => void }
  // Opens next week now, from its note. Needs a connection; the week the server returns shows.
  planNext: () => void
  planning: boolean
  // What the task sheet offers for a bank task (spec 112).
  offerFor: (task: Task) => SheetOffer | undefined
  // The sheet's Save: queued, and shown at once; the line says where it went.
  save: (task: Task, draft: Draft) => void
  // A bank task made by mistake: asked once, then sent; the week is read again once it's gone.
  deleting: UseDelete<Task>
  // Not this time, or Not doing it: a drop, asked once and sent as Delete is.
  removing: UseDelete<Task>
  // What the wrap-up sheet says, and the wrap-up itself. Offered on this week once next week is
  // open, on any day (spec 118).
  wrapUp?: { lines: string[]; confirm: () => void }
  // "Re-plan the rest of this week", or next week once it's planned, while the app has
  // something of its own it could move (spec 123). Needs a connection; the toast says what moved.
  replan?: { link: ReplanLink; offersToday: boolean; send: (includeToday: boolean) => void }
  // While the toast after a re-plan that moved something shows: puts it all back.
  undoReplan?: () => void
}

// The current week, and next week once it's open: as stored, then fresh. The current one
// is the phone's week, or the one after once that has been wrapped up early.
const CURRENT_AND_NEXT: WeeksRead = {
  stored: () => storedCurrentAndNext(),
  fresh: async () => {
    const current = await getWeek()
    return current.nextWeekOpen ? [current, await getWeek(weekAfter(current.week))] : [current]
  },
}

const NOTHING: WeeksRead = { stored: async () => [], fresh: async () => [] }

// Another week: read fresh each time, never from storage.
function otherWeek(monday: string): WeeksRead {
  return { stored: async () => [], fresh: async () => [await getWeek(monday)] }
}

// `shown` is the Monday of the week on show; none means this week. `onShowWeek` changes it.
export function useWeek(today: string, shown: string | undefined, onShowWeek: (week?: string) => void): UseWeek {
  const stored = useStoredWeeks(CURRENT_AND_NEXT, LOAD_FAILED)
  const current = stored.weeks?.[0]
  const next = stored.weeks?.[1]
  const thisWeek = current?.week ?? mondayOfDay(today)
  const limits = current && weekLimits(thisWeek, current.firstWeek ?? null)
  const outOfReach = limits && shown !== undefined && (shown < limits.first || shown > limits.last)
  const monday = shown === undefined || outOfReach ? thisWeek : shown
  // Until the current week is in, its read is the one shown: it says how far back to go and
  // whether next week is open, so another week isn't read before it's known to be in reach.
  // While a plan is on its way: the button says so and takes no second tap.
  const [planning, setPlanning] = useState(false)
  const [replanning, setReplanning] = useState(false)
  // The last re-plan's moves, for the toast's undo while that toast shows.
  const [undoable, setUndoable] = useState<{ week: string; moves: Move[]; line: string }>()
  const isStored = !current || monday === thisWeek || (monday === weekAfter(thisWeek) && next !== undefined)
  const otherRead = useMemo(() => (isStored ? NOTHING : otherWeek(monday)), [isStored, monday])
  const other = useStoredWeeks(otherRead, OTHER_FAILED)
  const source = isStored ? stored : other
  const plan = isStored ? (monday === thisWeek ? current : next) : other.weeks?.[0]
  const { messageDay, nameDay } = useMessageDay(source.message)
  const deleting = useDelete<Task>({ send: (task) => deleteTask(task.id), done: source.reload, failed: source.setMessage })
  const removing = useDelete<Task>({
    send: (task) => dropTask(task.id),
    done: source.reload,
    failed: source.setMessage,
    failure: REMOVE_FAILED,
  })

  // A bank task has no day, so nothing to swap it with, and it's ticked off from a day.
  function offerFor(task: Task): SheetOffer | undefined {
    return plan && { ...offers(task, { today, weekStatus: plan.status, swapSources: [], thisWeek }), canTick: false }
  }

  // Queued: the task shows on its new day at once, and waits there if it can't be sent.
  function save(task: Task, draft: Draft) {
    const { changes, message, day } = changesFor(task, draft, today, thisWeek)
    for (const change of changes) void enqueue({ ...change, id: newDeviceId() } as Change)
    source.setMessage(message)
    if (message && day) nameDay(message, day)
  }

  // No undo, so nothing changes on screen until the API says it's done. It waits for the
  // queue first (api/sendOrder.ts), so it sees every check-off.
  function confirmWrapUp() {
    if (!current) return
    stored.setMessage(undefined)
    const closing = current.week
    wrapUpWeek(closing)
      .then((wrapped) => {
        stored.keep([wrapped])
        planStore()
          .weeks.delete(closing)
          .catch(() => {})
      })
      .catch(() => stored.setMessage(WRAP_UP_FAILED))
  }

  // Not queued: placing a week is the server's work (ADR-008), and its answer is what shows.
  // Refused means another device has already moved the weeks on, so they're read again.
  function planNext() {
    if (planning) return
    source.setMessage(undefined)
    setPlanning(true)
    planNextWeek(weekAfter(thisWeek))
      .finally(() => setPlanning(false))
      .then((planned) => {
        stored.add(planned)
        markNextWeekOpen(thisWeek)
          .catch(() => {})
          .finally(stored.reload)
      })
      .catch((error: unknown) => {
        if (error instanceof SignedOutError) return
        if (error instanceof RefusedError) return stored.reload()
        source.setMessage(navigator.onLine === false ? PLAN_OFFLINE : PLAN_FAILED)
      })
  }

  // Not queued: placing is the server's work (ADR-008), and a re-plan replayed later could
  // move what the person has placed since. It waits for the queue first (api/sendOrder.ts).
  function replan(week: string, includeToday: boolean) {
    if (replanning) return
    stored.setMessage(undefined)
    setUndoable(undefined)
    setReplanning(true)
    replanWeek(week, includeToday)
      .finally(() => setReplanning(false))
      .then(({ week: replanned, moves }) => {
        stored.add(replanned)
        const line = replannedLine(moves.length)
        if (moves.length > 0) setUndoable({ week, moves, line })
        stored.setMessage(line)
      })
      .catch((error: unknown) => {
        if (error instanceof SignedOutError) return
        if (error instanceof RefusedError) return stored.reload()
        stored.setMessage(navigator.onLine === false ? REPLAN_OFFLINE : REPLAN_FAILED)
      })
  }

  function undo(week: string, moves: Move[]) {
    setUndoable(undefined)
    undoReplan(week, moves)
      .then((restored) => {
        stored.add(restored)
        stored.setMessage(UNDONE)
      })
      .catch((error: unknown) => {
        if (error instanceof SignedOutError) return
        stored.setMessage(UNDO_FAILED)
      })
  }

  const replanLink = plan && isStored ? replanLinkFor(plan, today, thisWeek) : undefined

  return {
    title: weekTitle(monday, thisWeek, today),
    range: weekRange(monday, today, plan ? firstDayOf(plan) : monday),
    week: plan && viewOf(plan, today, thisWeek),
    message: source.message,
    ...(messageDay && { messageDay }),
    clearMessage: () => source.setMessage(undefined),
    canGoBack: limits !== undefined && monday > limits.first,
    canGoForward: limits !== undefined && monday < limits.last,
    step: (weeks) => onShowWeek(toLocalDay(addDays(fromLocalDay(monday), weeks * 7))),
    toThisWeek: monday === thisWeek ? undefined : () => onShowWeek(undefined),
    nextWeekLink:
      current && monday === thisWeek
        ? { label: nextWeekLinkLabel(next !== undefined), open: next !== undefined, show: () => onShowWeek(weekAfter(thisWeek)) }
        : undefined,
    planNext,
    planning,
    offerFor,
    save,
    deleting,
    removing,
    wrapUp:
      current && next !== undefined && monday === thisWeek
        ? { lines: wrapUpLines(current), confirm: confirmWrapUp }
        : undefined,
    ...(plan &&
      replanLink && {
        replan: {
          link: replanLink,
          offersToday: replanLink === 'thisWeek' && offersToday(today, plan.week),
          send: (includeToday: boolean) => replan(plan.week, includeToday),
        },
      }),
    ...(undoable &&
      undoable.line === stored.message && { undoReplan: () => undo(undoable.week, undoable.moves) }),
  }
}

function viewOf(plan: Week, today: string, thisWeek: string): WeekView {
  // A week stored before weeks had a status is the current one or next, both open.
  const status = plan.status ?? 'open'
  const note = weekNote({ ...plan, status }, thisWeek, today)
  if (status === 'notOpen') {
    return {
      status,
      counts: plan.counts,
      countsLabel: EXPECTED_COUNTS,
      note,
      progress: [],
      days: knownDaySummaries(plan, today),
      bank: [],
    }
  }
  return {
    status,
    counts: plan.counts,
    note,
    progress: weekProgress(plan, today),
    days: daySummaries(plan, today),
    bank: plan.tasks.filter(isInBank),
  }
}

