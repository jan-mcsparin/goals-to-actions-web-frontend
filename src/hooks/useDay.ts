// A day's plan, ready to render, plus the actions the screen offers. The day, its "Still
// matter?" cards and the bank are all drawn from the day's week (ADR-010): the week the phone
// stored, then the fresh read, with the queue's changes replayed on top. Check off, uncheck,
// pull, and the task sheet's Save and Swap go into the queue and show at once; they never go back
// on a failed send, they wait. So do a quitting goal's answer and urge rating. "Still matter?" needs a connection: its card goes at once, and
// comes back if the answer can't be saved. Rules come from domain/.
import { useMemo, useState } from 'react'
import { answerStillMatters, deleteTask, dropTask, getWeek } from '../api/client.ts'
import { mondayOfDay, weekAfter } from '../api/dates.ts'
import { newDeviceId } from '../api/ids.ts'
import { enqueue } from '../api/queue.ts'
import type { StillMattersAnswer, Task, UrgeLevel, Week } from '../api/types.ts'
import {
  bankOf,
  bankRows,
  dayHeading,
  dayOf,
  groupByGoal,
  groupForList,
  progress,
  type Day,
  type Section,
  type TaskRow,
  waitingLine,
} from '../domain/today.ts'
import { nextUpLine } from '../domain/comingUp.ts'
import { REMOVE_FAILED } from '../domain/deleting.ts'
import type { SheetChange, Draft, SheetOffer } from '../domain/taskSheet.ts'
import { changesFor, offers, swapFor } from '../domain/taskSheet.ts'
import { notOpenDayOf, type NotOpenDay } from '../domain/notOpenDay.ts'
import { quitRows, type QuitRow } from '../domain/quitting.ts'
import type { Change } from '../domain/replay.ts'
import { checkOffNow, isDone, weekOf } from '../domain/tasks'
import { dayNote, firstDayOf, pickableDays, weekTitle, type PickableDay } from '../domain/week.ts'
import { storedCurrentAndNext } from '../storage/currentWeek.ts'
import { planStore } from '../storage/planStore.ts'
import { readNotNow, saveNotNow } from '../storage/stillMattersNotNow.ts'
import { readTodayView, saveTodayView, type TodayViewMode } from '../storage/viewPreference.ts'
import { useCurrentWeek } from './useCurrentWeek.ts'
import { useDelete, type UseDelete } from './useDelete.ts'
import { useQueue } from './useQueue.ts'
import { useMessageDay } from './useMessageDay.ts'
import { useStoredWeeks, type WeeksRead } from './useStoredWeeks.ts'

const LOAD_FAILED = "Couldn't load today. Try again in a moment."
// Only this week and next are kept on the phone; a day in any other is read online (ADR-010).
const OTHER_WEEK_FAILED = "Other weeks need a connection. They'll show once you're back online."
const SAVE_FAILED = "Couldn't save that. Try again."

export type DayView = {
  isToday: boolean
  // Tasks can be placed on today and later days of an open week: not on past days, nor in a week
  // that hasn't opened (it has no bank) or one wrapped up early (its bank has moved on).
  canPlace: boolean
  // A day that hasn't come can't be checked off: its circles are dashed (spec 112).
  canCheckOff: boolean
  // Before today: "This day has passed. You can still tick off what you did." (spec 081)
  isPast: boolean
  progress: { done: number; total: number }
  sections: Section[]
  // A quitting goal's held-or-not for the day; none on a future day. Not tasks: never counted.
  quitRows: QuitRow[]
  // A day of a week that hasn't opened shows only what's set and known (spec 082).
  notOpen?: NotOpenDay
  // A day of next week or a later one: whether its recurring work is placed yet (spec 118).
  note?: string
}

// Today's "Still matter?" card for one task, and what each answer does.
export type StillMattersAsk = {
  task: Task
  days: PickableDay[]
  keep: () => void
  drop: () => void
  reschedule: (day: string) => void
  notNow: () => void
}

export type UseDay = {
  // Known without loading, so it shows even when the day can't load.
  heading: string
  // The day's week, as Week titles it: where back goes.
  weekTitle: string
  day?: DayView
  // On Today only, and only what hasn't been waved off for the day.
  asking: StillMattersAsk[]
  // On Today only, while changes wait after a failed send: "3 changes waiting to send".
  waiting?: string
  // On today's date only: "Coming up: Haircut · Wed at 4:30 p.m.", from the stored week's nextUp.
  comingUp?: string
  message?: string
  // The day the message names, if any, for tapping it open (L6).
  messageDay?: string
  // Lets the message go once it has gone from the screen, so the same text set
  // again shows again.
  clearMessage: () => void
  view: TodayViewMode
  setView: (view: TodayViewMode) => void
  toggleDone: (taskId: string) => void
  // On a done task: the check-off sent again with the value, or with none to clear it (#32).
  logValue: (taskId: string, value: number | null) => void
  bankRows?: TaskRow[]
  pull: (bankTaskId: string) => void
  // What the task sheet offers for a task of this day (spec 112).
  offerFor: (task: Task) => SheetOffer | undefined
  // The sheet's Save: the edit, then the move, queued; the line says where it went.
  save: (task: Task, draft: Draft) => void
  // The sheet's swap list: picked, it's queued at once.
  swapWith: (task: Task, bankTask: Task) => void
  // A task made by mistake: asked once, then sent; the week is read again once it's gone.
  deleting: UseDelete<Task>
  // Not this time, or Not doing it: a drop, asked once and sent as Delete is (spec 082).
  removing: UseDelete<Task>
  answerQuitDay: (goalId: string, held: boolean) => void
  // Back to unknown: the answer and its urge rating.
  clearQuitDay: (goalId: string) => void
  // null clears the rating.
  rateUrge: (goalId: string, level: UrgeLevel | null) => void
}

// The day's week: what the phone has of it, and the fresh read. A day in next week reads this
// week too, whose bank its tasks can swap with (spec 112).
function weekRead(monday: string, also?: string): WeeksRead {
  const mondays = also ? [monday, also] : [monday]
  return {
    stored: async () => {
      const stored = await Promise.all(mondays.map((each) => planStore().weeks.get(each)))
      return stored[0] ? stored.filter((week) => week !== undefined) : []
    },
    fresh: async () => Promise.all(mondays.map((each) => getWeek(each))),
  }
}

// A day of the phone's week, or of the week before, may be one of the current week's leftover
// days after a mid-week wrap-up (spec 118), so it reads the current week as well as its own.
function mayBeLeftoverRead(monday: string): WeeksRead {
  return {
    stored: async () => {
      const [current] = await storedCurrentAndNext()
      if (!current || current.week === monday) return current ? [current] : []
      const own = await planStore().weeks.get(monday)
      return own ? [current, own] : [current]
    },
    fresh: async () => {
      const current = await getWeek()
      return current.week === monday ? [current] : [current, await getWeek(monday)]
    },
  }
}

// `known` is the current week as far as the phone knows: after a mid-week wrap-up, the one after
// the phone's, and the week after that is next week (API decision 7). The read is named by its
// kind, so it's only made again when the kind changes, not each time `known` is found.
type ReadKind = `next:${string}` | 'leftover' | 'own'

function readKind(monday: string, phonesWeek: string, known: string): ReadKind {
  if (monday === weekAfter(known)) return `next:${known}`
  if (monday === known || monday === phonesWeek || weekAfter(monday) === phonesWeek) return 'leftover'
  return 'own'
}

function readFor(monday: string, kind: ReadKind): WeeksRead {
  if (kind === 'leftover') return mayBeLeftoverRead(monday)
  if (kind === 'own') return weekRead(monday)
  return weekRead(monday, kind.slice('next:'.length))
}

// The week a day is drawn from: the current one when the day is among its days, else its own.
function weekHolding(weeks: Week[] | undefined, date: string, monday: string): Week | undefined {
  const current = weeks?.find((week) => week.isCurrent && week.week !== monday && week.days.some((day) => day.day === date))
  return current ?? weeks?.find((week) => week.week === monday)
}

export function useDay(date: string, today: string, { signedOut = false }: { signedOut?: boolean } = {}): UseDay {
  const monday = mondayOfDay(date)
  const phonesWeek = mondayOfDay(today)
  const stored = useCurrentWeek(today).thisWeek
  const known = stored > phonesWeek ? stored : phonesWeek
  const isNextWeek = monday === weekAfter(known)
  const kind = useMemo(() => readKind(monday, phonesWeek, known), [monday, phonesWeek, known])
  const read = useMemo(() => readFor(monday, kind), [monday, kind])
  const isOtherWeek = monday < phonesWeek || monday > weekAfter(known)
  const { weeks, message, setMessage, reload } = useStoredWeeks(read, isOtherWeek ? OTHER_WEEK_FAILED : LOAD_FAILED)
  const { messageDay, nameDay } = useMessageDay(message)
  const queue = useQueue()
  const [view, setViewState] = useState(readTodayView)
  // Kept with its day: Today can stay open past midnight, and yesterday's Not now is over then.
  const [notNowSaved, setNotNow] = useState(() => ({ day: today, ids: readNotNow(today) }))
  const notNow = notNowSaved.day === today ? notNowSaved.ids : []
  // "Still matter?" answers on their way: their cards are hidden meanwhile.
  const [answering, setAnswering] = useState<string[]>([])
  const week = weekHolding(weeks, date, monday)
  const thisWeek = isNextWeek ? weeks?.find((each) => each.week === known) : undefined
  const plan = week && dayOf(week, date)
  const bank = week && bankOf(week)
  const deleting = useDelete<Task>({
    send: (task) => deleteTask(task.id),
    done: reload,
    failed: setMessage,
  })
  const removing = useDelete<Task>({
    send: (task) => dropTask(task.id),
    done: reload,
    failed: setMessage,
    failure: REMOVE_FAILED,
  })

  function setView(next: TodayViewMode) {
    setViewState(next)
    saveTodayView(next)
  }

  // A check-off reads the clock once: the moment shown is the one sent. On a past day it counts
  // for that day (spec 081).
  function toggleDone(taskId: string) {
    const task = plan?.tasks.find((candidate) => candidate.id === taskId)
    if (!task) return
    setMessage(undefined)
    void enqueue(
      isDone(task)
        ? { kind: 'uncheck', id: newDeviceId(), taskId }
        : { kind: 'checkOff', id: newDeviceId(), taskId, checkOff: checkOffNow(date, today) },
    )
  }

  function logValue(taskId: string, value: number | null) {
    const task = plan?.tasks.find((candidate) => candidate.id === taskId)
    if (!task || !isDone(task) || !task.completedAt || !task.completedOn) return
    setMessage(undefined)
    const checkOff = { completedAt: task.completedAt, completedOn: task.completedOn, valueLogged: value }
    void enqueue({ kind: 'checkOff', id: newDeviceId(), taskId, checkOff })
  }

  function pull(bankTaskId: string) {
    const task = bank?.find((candidate) => candidate.id === bankTaskId)
    const taskWeek = task && weekOf(task)
    if (!plan || !taskWeek) return
    setMessage(undefined)
    void enqueue({ kind: 'place', id: newDeviceId(), taskId: bankTaskId, week: taskWeek, day: plan.date })
  }

  function queueChange(change: SheetChange) {
    void enqueue({ ...change, id: newDeviceId() } as Change)
  }

  // Its week's bank first; a task in next week can also take one you added from this week's,
  // while this week is open. Wrapped up, its bank has moved on to next week's.
  function swapSources(task: Task): Task[] {
    const own = (bank ?? []).filter((candidate) => candidate.id !== task.id)
    if (thisWeek?.status !== 'open') return own
    const ownIds = new Set(own.map((candidate) => candidate.id))
    const fromThisWeek = bankOf(thisWeek).filter(
      (candidate) => candidate.origin === 'byHand' && !ownIds.has(candidate.id),
    )
    return [...own, ...fromThisWeek]
  }

  function offerFor(task: Task): SheetOffer | undefined {
    if (!week) return undefined
    return offers(task, { today, weekStatus: week.status, swapSources: swapSources(task), thisWeek: currentWeek(week, known) })
  }

  function save(task: Task, draft: Draft) {
    const { changes, message, day } = changesFor(task, draft, today, currentWeek(week, known))
    changes.forEach(queueChange)
    setMessage(message)
    if (message && day) nameDay(message, day)
  }

  function swapWith(task: Task, bankTask: Task) {
    const { change, message, day } = swapFor(task, bankTask, today)
    queueChange(change)
    setMessage(message)
    nameDay(message, day)
  }

  function answerQuitDay(goalId: string, held: boolean) {
    setMessage(undefined)
    void enqueue({ kind: 'answerQuitDay', id: newDeviceId(), goalId, day: date, held })
  }

  function clearQuitDay(goalId: string) {
    const row = week && quitRows(week, date, today).find((candidate) => candidate.goalId === goalId)
    setMessage(undefined)
    void enqueue({ kind: 'clearQuitDay', id: newDeviceId(), goalId, day: date })
    if (row?.urge) void enqueue({ kind: 'clearUrgeRating', id: newDeviceId(), goalId, day: date })
  }

  function rateUrge(goalId: string, level: UrgeLevel | null) {
    setMessage(undefined)
    void enqueue(
      level === null
        ? { kind: 'clearUrgeRating', id: newDeviceId(), goalId, day: date }
        : { kind: 'rateUrge', id: newDeviceId(), goalId, day: date, level },
    )
  }

  // The card goes at once; the week is read again once the answer is saved, so a day or a
  // drop shows where it lands. If it can't be saved, the card comes back.
  function answer(task: Task, reply: StillMattersAnswer) {
    if (!plan?.stillMatters.some((candidate) => candidate.id === task.id)) return
    setAnswering((ids) => [...ids, task.id])
    setMessage(undefined)

    answerStillMatters(task.id, reply)
      .then(reload)
      .catch(() => {
        setAnswering((ids) => ids.filter((id) => id !== task.id))
        setMessage(SAVE_FAILED)
      })
  }

  function askAbout(task: Task): StillMattersAsk {
    const taskWeek = weekOf(task)
    return {
      task,
      days: taskWeek === null ? [] : pickableDays(taskWeek, today, taskWeek === week?.week ? firstDayOf(week) : taskWeek),
      keep: () => answer(task, { answer: 'keep' }),
      drop: () => answer(task, { answer: 'drop' }),
      reschedule: (day) => taskWeek !== null && answer(task, { answer: 'schedule', week: taskWeek, day }),
      notNow: () => {
        const ids = [...notNow, task.id]
        setNotNow({ day: today, ids })
        saveNotNow(today, ids)
      },
    }
  }

  const asked = (plan?.stillMatters ?? []).filter((task) => !notNow.includes(task.id) && !answering.includes(task.id))
  return {
    heading: dayHeading(date, today),
    weekTitle: weekTitle(week?.week ?? monday, currentWeek(week, known), today),
    day: plan && week && viewOf(plan, week, view, today, currentWeek(week, known)),
    asking: date === today ? asked.map(askAbout) : [],
    // Signed out, the banner or sheet says how many wait.
    waiting: date === today && queue.stalled && !signedOut ? waitingLine(queue.waiting) : undefined,
    comingUp: date === today ? nextUpLine(week?.nextUp, today) : undefined,
    message,
    ...(messageDay && { messageDay }),
    clearMessage: () => setMessage(undefined),
    view,
    setView,
    toggleDone,
    logValue,
    bankRows: bank && bankRows(bank),
    pull,
    offerFor,
    save,
    swapWith,
    deleting,
    removing,
    answerQuitDay,
    clearQuitDay,
    rateUrge,
  }
}

// The current week, as Week counts it: the one known, or the one after once it reads closed
// (wrapped up early, before the phone has stored the new one).
function currentWeek(week: Week | undefined, known: string): string {
  if (week?.isCurrent) return week.week
  return week?.status === 'closed' && week.week === known ? weekAfter(known) : known
}

function viewOf(plan: Day, week: Week, view: TodayViewMode, today: string, thisWeek: string): DayView {
  const sections = view === 'byGoal' ? groupByGoal(plan) : groupForList(plan)
  return {
    isToday: plan.date === today,
    canPlace: plan.date >= today && week.status === 'open',
    canCheckOff: plan.date <= today,
    isPast: plan.date < today,
    progress: progress(plan),
    sections,
    quitRows: quitRows(week, plan.date, today),
    ...(week.status === 'notOpen' && { notOpen: notOpenDayOf(week, plan.date) }),
    note: dayNote({ ...week, status: week.status ?? 'open' }, thisWeek),
  }
}
