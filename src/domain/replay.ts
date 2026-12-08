// What the screen shows of a week: the week as the server sent it, with the
// changes not yet confirmed replayed on top (ADR-010). One rule per kind of
// change; a rule does nothing when its task isn't in the week. The stored week
// is never changed: each rule returns a new one.
import { mondayOfDay, weekAfter, weekForDay } from '../api/dates.ts'
import type { CheckOff, NewTask, QuitDay, Task, TaskEdit, UrgeLevel, Week, WeekCounts } from '../api/types.ts'
import { checkedOff, inTheBank, placedOnDay, uncheckedOff } from './tasks.ts'

// Where a new task is expected to go: a week's bank (no day), or a day in it.
export type Place = { week: string; day: string | null }

// A queued change: the request it sends, and what it does to the week. `id` is
// the change's own; a new task's id is `taskId`, so sending it twice is one task.
export type Change =
  | { kind: 'checkOff'; id: string; taskId: string; checkOff: CheckOff }
  | { kind: 'uncheck'; id: string; taskId: string }
  // `task` is the task as it was, sent with a move to another week so that week can show it.
  | { kind: 'place'; id: string; taskId: string; week: string; day: string; task?: Task }
  // `task` is carried for a waiting step, in no week yet, so the bank can show it (spec 113).
  | { kind: 'toBank'; id: string; taskId: string; week: string; task?: Task }
  // A one-off goal's step leaves its week and waits on the goal again (API #72).
  | { kind: 'later'; id: string; taskId: string }
  // `bankWeek` is the bank task's week when it's another; then `bankTask` is the bank task as it
  // was, so the day's week can show it before the server answers (API #72).
  | {
      kind: 'swap'
      id: string
      taskId: string
      week: string
      bankTaskId: string
      day: string
      bankWeek?: string
      bankTask?: Task
    }
  // What was typed, sent whole (the task sheet's Save).
  | { kind: 'edit'; id: string; taskId: string; edit: TaskEdit }
  | { kind: 'addTask'; id: string; taskId: string; task: NewTask; goalLabel: string | null; place: Place | null }
  | QuitChange

// A quitting goal's day: each states its end result, so sending it twice is the same.
export type QuitChange =
  | { kind: 'answerQuitDay'; id: string; goalId: string; day: string; held: boolean }
  | { kind: 'clearQuitDay'; id: string; goalId: string; day: string }
  | { kind: 'rateUrge'; id: string; goalId: string; day: string; level: UrgeLevel }
  | { kind: 'clearUrgeRating'; id: string; goalId: string; day: string }

export function replay(week: Week, changes: Change[]): Week {
  return changes.reduce((before, change) => recounted(before, applyChange(before, change)), week)
}

function applyChange(week: Week, change: Change): Week {
  switch (change.kind) {
    case 'checkOff':
      return withTask(week, change.taskId, (task) => checkedOff(task, change.checkOff))
    case 'uncheck':
      return withTask(week, change.taskId, uncheckedOff)
    case 'place':
      return placed(week, change)
    case 'toBank':
      return banked(week, change)
    case 'later':
      return { ...week, tasks: week.tasks.filter((task) => task.id !== change.taskId) }
    case 'swap':
      if (change.bankWeek && change.bankWeek !== change.week) return swappedAcross(week, change)
      return change.week === week.week ? swapped(week, change.taskId, change.bankTaskId, change.day) : week
    case 'edit':
      return withTask(week, change.taskId, (task) => edited(task, change.edit))
    case 'addTask':
      return added(week, change)
    default:
      return withQuitDay(week, change)
  }
}

// The day as the change leaves it; the goal's other days, and other goals, as they were.
export function quitDayAfter(day: QuitDay, change: QuitChange): QuitDay {
  switch (change.kind) {
    case 'answerQuitDay':
      return { ...day, held: change.held }
    case 'clearQuitDay':
      return { ...day, held: null }
    case 'rateUrge':
      return { ...day, urge: change.level }
    case 'clearUrgeRating':
      return { ...day, urge: null }
  }
}

export function isQuitChange(change: Change): change is QuitChange {
  return ['answerQuitDay', 'clearQuitDay', 'rateUrge', 'clearUrgeRating'].includes(change.kind)
}

function withQuitDay(week: Week, change: QuitChange): Week {
  const goal = week.quittingGoals.find((candidate) => candidate.id === change.goalId)
  if (!goal?.days.some((day) => day.day === change.day)) return week
  return {
    ...week,
    quittingGoals: week.quittingGoals.map((candidate) =>
      candidate === goal
        ? { ...goal, days: goal.days.map((day) => (day.day === change.day ? quitDayAfter(day, change) : day)) }
        : candidate,
    ),
  }
}

function withTask(week: Week, taskId: string, change: (task: Task) => Task): Week {
  if (!week.tasks.some((task) => task.id === taskId)) return week
  return { ...week, tasks: week.tasks.map((task) => (task.id === taskId ? change(task) : task)) }
}

// Within the week it was made in, the task moves to its day. To a day in another week: it leaves
// the week it was in, and shows in the day's week when that's stored (spec 082). A waiting step,
// in no week yet, shows on its day from the task the change carries (spec 031).
function placed(week: Week, change: Extract<Change, { kind: 'place' }>): Week {
  const dayWeek = weekHoldingDay(week, change.day)
  if (dayWeek === week.week) {
    if (week.tasks.some((task) => task.id === change.taskId)) {
      return change.week === week.week ? withTask(week, change.taskId, (task) => placedOnDay(task, change.day)) : week
    }
    if (!change.task) return week
    return { ...week, tasks: [...week.tasks, placedOnDay({ ...change.task, week: dayWeek }, change.day)] }
  }
  if (change.week !== week.week) return week
  return { ...week, tasks: week.tasks.filter((task) => task.id !== change.taskId) }
}

// In the week the change was made in, the task's day is cleared; a waiting step it carries joins
// that week's bank.
function banked(week: Week, change: Extract<Change, { kind: 'toBank' }>): Week {
  if (change.week !== week.week) return week
  if (week.tasks.some((task) => task.id === change.taskId)) return withTask(week, change.taskId, inTheBank)
  if (!change.task) return week
  return { ...week, tasks: [...week.tasks, inTheBank({ ...change.task, week: week.week })] }
}

// The bank task takes the day task's place in the order, and the other way round.
function swapped(week: Week, taskId: string, bankTaskId: string, day: string): Week {
  const toBank = week.tasks.find((task) => task.id === taskId)
  const placed = week.tasks.find((task) => task.id === bankTaskId)
  if (!toBank || !placed) return week
  return {
    ...week,
    tasks: week.tasks.map((task) =>
      task.id === taskId ? placedOnDay(placed, day) : task.id === bankTaskId ? inTheBank(toBank) : task,
    ),
  }
}

// Across weeks: in the day's week, the task goes to the bank and the bank task it carries takes
// the day; in the bank's week, the bank task leaves.
function swappedAcross(week: Week, change: Extract<Change, { kind: 'swap' }>): Week {
  if (week.week === change.bankWeek) {
    return { ...week, tasks: week.tasks.filter((task) => task.id !== change.bankTaskId) }
  }
  const toBank = week.week === change.week && week.tasks.find((task) => task.id === change.taskId)
  if (!toBank) return week
  const tasks = week.tasks.map((task) => (task === toBank ? inTheBank(toBank) : task))
  if (!change.bankTask || week.tasks.some((task) => task.id === change.bankTaskId)) return { ...week, tasks }
  return { ...week, tasks: [...tasks, placedOnDay({ ...change.bankTask, week: week.week }, change.day)] }
}

export function edited(task: Task, edit: TaskEdit): Task {
  return { ...task, title: edit.title, dueDate: edit.dueDate ?? null, timeOfDay: edit.timeOfDay ?? null }
}

// Shown where it's expected until the week read has it; then the server's copy shows.
function added(week: Week, change: Extract<Change, { kind: 'addTask' }>): Week {
  if (change.place?.week !== week.week || week.tasks.some((task) => task.id === change.taskId)) return week
  return { ...week, tasks: [...week.tasks, newTask(change.taskId, change.task, change.goalLabel, change.place)] }
}

// A task added by hand, as the server is expected to send it back. With no place it waits.
export function newTask(id: string, task: NewTask, goalLabel: string | null, place: Place | null): Task {
  return {
    id,
    title: task.title,
    origin: 'byHand',
    state: 'open',
    goalId: task.goalId ?? null,
    goalLabel,
    aspiration: null,
    recurringItemId: null,
    fixedDay: false,
    dueDate: task.dueDate ?? null,
    timeOfDay: task.timeOfDay ?? null,
    valueLogged: null,
    completedAt: null,
    completedOn: null,
    week: place?.week ?? null,
    plannedDay: place?.day ?? null,
    placedByHand: (place?.day ?? null) !== null,
    carriedOver: 0,
    atClose: place ? 'carriesOver' : null,
    stillMatters: false,
    weekOutcome: null,
  }
}

// Where the server is expected to put a new task, for showing it before the
// answer arrives (settled in spec 043b). The server still decides (ADR-008):
// its answer replaces this. `current` is the current week as last read.
export function predictedPlace(task: NewTask, current: Week | undefined, today: string): Place | null {
  if (task.day) return dayPlace(task.day, current, today)
  if (!current) return null
  const open = current.nextWeekOpen ? [current.week, weekAfter(current.week)] : [current.week]
  if (!task.dueDate) return { week: current.week, day: null }
  const dueWeek = mondayOfDay(task.dueDate)
  if (dueWeek <= current.week) return { week: current.week, day: null }
  return open.includes(dueWeek) ? { week: dueWeek, day: null } : null
}

// A day from today on, in the current week or later, is pinned there, whether or not its week is
// open or stored (API #50); a week the phone doesn't store isn't replayed, so then it only gives
// the line. A day before that goes in the current week's bank.
// After a mid-week wrap-up, a day from today on before the new Monday is the current week's
// (spec 118).
function dayPlace(day: string, current: Week | undefined, today: string): Place | null {
  if (day >= today) return { week: current ? weekForDay(day, current.week) : mondayOfDay(day), day }
  return current ? { week: current.week, day: null } : null
}

// The week a day is in, seen from a stored week: this one for one of its leftover days (before
// its Monday, after a mid-week wrap-up), else the day's own.
function weekHoldingDay(week: Week, day: string): string {
  return day < week.week && week.days.some((each) => each.day === day) ? week.week : mondayOfDay(day)
}

type Bucket = keyof Omit<WeekCounts, 'goals'>

const BUCKETS: Record<Task['origin'], Bucket> = { weeklyTarget: 'goalSessions', recurringItem: 'upkeep', byHand: 'added' }

// The week's and each day's counts, and whether a day is full, follow the tasks a change moved,
// added or took out of the week, as the server counts them: every task the read returns, and on
// a day each one with that planned day. A day with no counts (a week not yet open) stays as sent.
function recounted(before: Week, after: Week): Week {
  if (after === before || after.tasks === before.tasks) return after
  const was = new Map(before.tasks.map((task) => [task.id, task]))
  const is = new Map(after.tasks.map((task) => [task.id, task]))
  let counts = after.counts
  let days = after.days
  for (const taskId of new Set([...was.keys(), ...is.keys()])) {
    const from = was.get(taskId)
    const to = is.get(taskId)
    if (!movedInOrOut(from, to)) continue
    if (from) {
      if (!to) counts = withCount(counts, BUCKETS[from.origin], -1)
      days = withDayCount(days, from, -1)
    }
    if (to) {
      if (!from) counts = withCount(counts, BUCKETS[to.origin], 1)
      days = withDayCount(days, to, 1)
    }
  }
  return counts === after.counts && days === after.days ? after : { ...after, counts, days }
}

// Added to the week, taken out of it, or moved to another day or the bank.
function movedInOrOut(from: Task | undefined, to: Task | undefined): boolean {
  if (!from || !to) return from !== to
  return from.plannedDay !== to.plannedDay
}

function withCount<T extends Record<Bucket, number>>(counts: T, bucket: Bucket, by: number): T {
  return { ...counts, [bucket]: counts[bucket] + by }
}

function withDayCount(days: Week['days'], task: Task, by: number): Week['days'] {
  if (task.plannedDay === null) return days
  return days.map((mark) => {
    if (mark.day !== task.plannedDay || !mark.counts) return mark
    const counts = withCount(mark.counts, BUCKETS[task.origin], by)
    return { ...mark, counts, full: counts.goalSessions + counts.upkeep + counts.added >= mark.cap }
  })
}
