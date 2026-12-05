// What the Today screen shows, drawn from the week read (ADR-010). Components render these
// sections as they come; all grouping, ordering and wording lives here.
import { fromLocalDay } from '../api/dates.ts'
import type { Task, TimeOfDay, Week } from '../api/types.ts'
import { canTickLate, isDone, isInBank, isOnDay } from './tasks'
import { formatNumber } from './targets.ts'

export type TaskRow = {
  task: Task
  timeLabel?: string
  subline?: string
  // From a fixed-day recurring item (trash on Tuesday): it stays on its day.
  fixed?: true
  // How an unfinished task ended with its week, on a past day (spec 081).
  outcome?: string
  // A done task under a goal with an amount target this week: what was logged, or the offer
  // to log it (#32).
  value?: LoggedValue
}

// "Add miles", or "12.5 miles" once logged.
export type LoggedValue = { unit: string; logged: number | null; label: string }

export type Progress = { done: number; total: number }

// A group under a heading in By goal (Keep life running or a goal's card), with its bar.
type Group = {
  id: string
  title: string
  rows: TaskRow[]
  // By goal only: how much of this card is done on the day.
  progress?: Progress
  label?: never
}

// List's one section is the day in order, not a group: no heading, named for screen readers.
type DayList = {
  id: string
  label: string
  rows: TaskRow[]
  title?: never
  progress?: never
}

export type Section = Group | DayList

// One day of a week: its tasks, and the tasks asking "Still matter?" wherever they sit that
// week (Today shows them).
export type Day = {
  date: string
  tasks: Task[]
  stillMatters: Task[]
  // Goal id to unit, for the week's goals with an amount target: their done tasks can log a value.
  amountUnits?: Record<string, string>
}

const KEEP_LIFE_RUNNING = 'Keep life running'

export function dayOf(week: Week, date: string): Day {
  return {
    date,
    tasks: week.tasks.filter((task) => task.plannedDay === date),
    stillMatters: week.tasks.filter((task) => task.stillMatters),
    amountUnits: Object.fromEntries(
      week.goals.filter((goal) => goal.weeklyTarget.kind === 'amount').map((goal) => [goal.id, goal.weeklyTarget.unit]),
    ),
  }
}

// The week's tasks not yet on a day, in the order the week sends them.
export function bankOf(week: Week): Task[] {
  return week.tasks.filter(isInBank)
}

export function dayHeading(day: string, today: string): string {
  const calendarDay = fromLocalDay(day)
  const weekday = calendarDay.toLocaleDateString('en-US', { weekday: 'long' })
  if (day === today) return `Today · ${weekday}`
  return `${weekday} · ${calendarDay.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
}

// Today's one quiet line while changes wait after a failed send (ADR-010).
export function waitingLine(count: number): string {
  return count === 1 ? '1 change waiting to send' : `${count} changes waiting to send`
}

export function progress(plan: Day): Progress {
  return countDone(visibleTasks(plan))
}

function countDone(tasks: Task[]): Progress {
  return { done: tasks.filter(isDone).length, total: tasks.length }
}

export function timeLabel({ kind, time }: TimeOfDay): string {
  return `${kind} ${formatClock(time)}`
}

// "Be strong · Be fit": the task's goal and that goal's aspiration, as the week names them. A
// recurring item's task under an aspiration with no goal is named by the aspiration alone.
export function goalSubline(task: Pick<Task, 'goalLabel' | 'aspiration'>): string | undefined {
  if (!task.goalLabel) return task.aspiration?.name
  return task.aspiration ? `${task.goalLabel} · ${task.aspiration.name}` : task.goalLabel
}

// A task row's second line. A count goal's session is named after its unit ("Lifting session"), so
// the line names the goal and its aspiration. An amount goal's session is titled with the goal, so
// the line doesn't name it again: only the aspiration, and nothing without one.
export function rowSubline(task: Pick<Task, 'title' | 'goalLabel' | 'aspiration'>): string | undefined {
  if (task.goalLabel && task.title === task.goalLabel) return task.aspiration?.name
  return goalSubline(task)
}

// The day in order: timed tasks at their times across every kind, untimed after, done at the end.
export function groupForList(plan: Day): Section[] {
  const tasks = doneLast(inDayOrder(visibleTasks(plan)))
  if (tasks.length === 0) return []
  return [{ id: 'day', label: 'Tasks', rows: tasks.map((task) => rowFor(task, rowSubline(task), plan.amountUnits)) }]
}

export function groupByGoal(plan: Day): Section[] {
  const tasks = inDayOrder(visibleTasks(plan))
  const maintenance: Group = {
    id: 'keep-life-running',
    title: KEEP_LIFE_RUNNING,
    rows: doneLast(tasks.filter(isMaintenance)).map((task) => rowFor(task, undefined, plan.amountUnits)),
  }
  const goalCards = cardsByPriority(tasks).map((cardTask) => ({
    id: cardOf(cardTask)!,
    title: goalSubline(cardTask)!,
    rows: doneLast(tasks.filter((task) => cardOf(task) === cardOf(cardTask))).map((task) => rowFor(task, undefined, plan.amountUnits)),
  }))
  return [maintenance, ...goalCards]
    .filter((section) => section.rows.length > 0)
    .map((section) => ({ ...section, progress: countDone(section.rows.map((row) => row.task)) }))
}

export function bankRows(tasks: Task[]): TaskRow[] {
  return tasks.map((task) => rowFor(task, rowSubline(task)))
}

// A task that went back to the bank is no longer part of today. One that ended with its week
// (rolled over or lapsed) still shows on its day, whatever it became since (spec 081).
function visibleTasks(plan: Day): Task[] {
  return plan.tasks.filter((task) => isOnDay(task) || task.weekOutcome !== null)
}

// "Moved on to the next week · tap if you did it": how an unfinished task ended with its week.
// Nothing once it's done, or while it's still in play.
export function outcomeLine(task: Task): string | undefined {
  if (isDone(task) || task.weekOutcome === null) return undefined
  if (!canTickLate(task)) return 'Moved on to the next week'
  return task.weekOutcome === 'rolledOver' ? 'Moved on to the next week · tap if you did it' : 'Tap if you did it'
}

// Under no goal and no aspiration: it keeps life running.
function isMaintenance(task: Task): boolean {
  return cardOf(task) === null
}

// The By goal card a task sits on: its goal's, or for a recurring item's task with no goal,
// its aspiration's own.
function cardOf(task: Task): string | null {
  return task.goalId ?? task.aspiration?.id ?? null
}

// Timed tasks anchor the day in time order; untimed ones follow in plan order.
export function inDayOrder(tasks: Task[]): Task[] {
  const timed = tasks
    .filter((task) => task.timeOfDay)
    .sort((a, b) => a.timeOfDay!.time.localeCompare(b.timeOfDay!.time))
  const untimed = tasks.filter((task) => !task.timeOfDay)
  return [...timed, ...untimed]
}

// Done tasks sink below the rest, each part keeping its order; worked out afresh each time, so
// an unticked task is back in its place.
function doneLast(tasks: Task[]): Task[] {
  return [...tasks.filter((task) => !isDone(task)), ...tasks.filter(isDone)]
}

function rowFor(task: Task, subline?: string, amountUnits: Record<string, string> = {}): TaskRow {
  const outcome = outcomeLine(task)
  const value = loggedValue(task, amountUnits)
  return {
    task,
    ...(task.timeOfDay && { timeLabel: timeLabel(task.timeOfDay) }),
    ...(subline && { subline }),
    ...(task.fixedDay && { fixed: true as const }),
    ...(outcome && { outcome }),
    ...(value && { value }),
  }
}

function loggedValue(task: Task, amountUnits: Record<string, string>): LoggedValue | undefined {
  const unit = task.goalId ? amountUnits[task.goalId] : undefined
  if (!unit || !isDone(task)) return undefined
  const logged = task.valueLogged
  return { unit, logged, label: logged === null ? `Add ${unit}` : `${formatNumber(logged)} ${unit}` }
}

// One task per card, in its aspiration's priority order, an aspiration's goals before its own
// card; goals under none, or a retired one, come last.
function cardsByPriority(tasks: Task[]): Task[] {
  const firsts = tasks.filter((task, index) => !isMaintenance(task) && tasks.findIndex((other) => cardOf(other) === cardOf(task)) === index)
  const priorityOf = (task: Task) => task.aspiration?.position ?? Infinity
  const ownCard = (task: Task) => (task.goalId === null ? 1 : 0)
  return [...firsts].sort((a, b) => priorityOf(a) - priorityOf(b) || ownCard(a) - ownCard(b))
}

function formatClock(time: string): string {
  const [hours, minutes] = time.split(':').map(Number)
  const hour12 = hours % 12 || 12
  const suffix = hours < 12 ? 'a.m.' : 'p.m.'
  const clock = minutes === 0 ? `${hour12}` : `${hour12}:${String(minutes).padStart(2, '0')}`
  return `${clock} ${suffix}`
}
