// The task sheet (spec 112): what it offers for a task, and what Save and Swap send. The sheet
// renders this; the hooks queue what it returns. No React.
import { addDays, fromLocalDay, mondayOfDay, toLocalDay } from '../api/dates.ts'
import type { Task, TimeOfDay, Week } from '../api/types.ts'
import { weekdayAndDate } from './add.ts'
import type { Change } from './replay.ts'
import { isDone } from './tasks.ts'

export const PAST_DAY_NOTE = 'This day has passed. Tick it off if you did it.'

export type SheetContext = {
  today: string
  // The status of the week the task is shown in.
  weekStatus: Week['status']
  // The bank tasks a swap can draw from, in the order to list them.
  swapSources: Task[]
}

export type WhenOffer = {
  // Whether In the bank is offered beside On a day.
  bank: boolean
  // The days the date input allows; no max for a task added by hand, which can go to any week.
  min: string
  max?: string
}

export type SheetOffer = {
  // The line above the name: "Goal session", "Added by you", "Keep life running · fixed day".
  heading: string
  // Where it came from, linking its goal.
  from?: { label: string; goalId: string }
  editable: boolean
  canTick: boolean
  note?: string
  when: WhenOffer | null
  swap: Task[]
  drop: 'Not this time' | 'Not doing it' | null
  canDelete: boolean
}

// What the sheet's fields hold.
export type Draft = {
  title: string
  dueDate: string | null
  timeOfDay: TimeOfDay | null
  when: 'day' | 'bank'
  day: string | null
}

// A change as the sheet makes it: the hook gives it its id.
export type SheetChange = Change extends infer C ? (C extends Change ? Omit<C, 'id'> : never) : never

export function offers(task: Task, { today, weekStatus, swapSources }: SheetContext): SheetOffer {
  const base = { heading: headingOf(task), from: fromOf(task) }
  const past = weekStatus === 'closed' || (task.plannedDay !== null && task.plannedDay < today)
  if (past || task.state !== 'open') {
    return {
      ...base,
      editable: false,
      canTick: task.state !== 'dropped' && (isDone(task) || dayHasCome(task, today)),
      ...(task.plannedDay !== null && task.plannedDay < today && { note: PAST_DAY_NOTE }),
      when: null,
      swap: [],
      drop: null,
      canDelete: false,
    }
  }
  const byHand = task.origin === 'byHand'
  const notOpen = weekStatus === 'notOpen'
  const onDay = task.plannedDay !== null
  return {
    ...base,
    editable: true,
    canTick: !notComeYet(task, today, weekStatus),
    ...(task.fixedDay && { note: fixedDayNote(task) }),
    when: {
      bank: !task.fixedDay && !notOpen,
      min: task.week && !byHand && task.week > today ? task.week : today,
      max: byHand || !task.week ? undefined : toLocalDay(addDays(fromLocalDay(task.week), 6)),
    },
    swap: onDay && !task.fixedDay && !notOpen ? swapSources : [],
    drop: byHand ? 'Not doing it' : 'Not this time',
    canDelete: byHand,
  }
}

export function draftOf(task: Task): Draft {
  return {
    title: task.title,
    dueDate: task.dueDate,
    timeOfDay: task.timeOfDay,
    when: task.plannedDay === null ? 'bank' : 'day',
    day: task.plannedDay,
  }
}

// What Save sends, in order: the edit, then the move. And the line that says where it went.
// `thisWeek` is the current week as Week counts it: the phone's, or the one after once the
// phone's week has been wrapped up early.
export function changesFor(
  task: Task,
  draft: Draft,
  today: string,
  thisWeek = mondayOfDay(today),
): { changes: SheetChange[]; message?: string } {
  const changes: SheetChange[] = []
  const title = draft.title.trim() || task.title
  if (title !== task.title || draft.dueDate !== task.dueDate || !sameTime(draft.timeOfDay, task.timeOfDay)) {
    changes.push({
      kind: 'edit',
      taskId: task.id,
      edit: { title, dueDate: draft.dueDate, timeOfDay: draft.timeOfDay },
    })
  }
  const edited = { ...task, title, dueDate: draft.dueDate, timeOfDay: draft.timeOfDay }
  const move = moveFor(edited, draft, today, thisWeek)
  if (move) changes.push(move.change)
  return { changes, message: move?.message ?? (changes.length > 0 ? 'Saved.' : undefined) }
}

// Picking a bank task swaps at once. One from another week's bank names it, and is carried so
// the day's week shows it before the server answers.
export function swapFor(task: Task, bankTask: Task, today: string): { change: SheetChange; message: string } {
  const week = task.week!
  const day = task.plannedDay!
  const across = bankTask.week !== week
  return {
    change: {
      kind: 'swap',
      taskId: task.id,
      week,
      bankTaskId: bankTask.id,
      day,
      ...(across && { bankWeek: bankTask.week!, bankTask }),
    },
    message: `Swapped: ${bankTask.title} is on ${weekdayAndDate(day, today)}.`,
  }
}

function moveFor(
  task: Task,
  draft: Draft,
  today: string,
  thisWeek: string,
): { change: SheetChange; message: string } | undefined {
  const week = task.week
  if (week === null) return undefined
  if (draft.when === 'bank') {
    if (task.plannedDay === null) return undefined
    const which = week === thisWeek ? 'this' : 'next'
    return { change: { kind: 'toBank', taskId: task.id, week }, message: `In ${which} week's bank.` }
  }
  if (draft.day === null || draft.day === task.plannedDay) return undefined
  const otherWeek = mondayOfDay(draft.day) !== week
  return {
    change: { kind: 'place', taskId: task.id, week, day: draft.day, ...(otherWeek && { task }) },
    message: `Moved to ${weekdayAndDate(draft.day, today)}.`,
  }
}

function headingOf(task: Task): string {
  if (task.origin === 'weeklyTarget') return 'Goal session'
  if (task.origin === 'byHand') return 'Added by you'
  const where = task.aspiration?.name ?? 'Keep life running'
  return task.fixedDay ? `${where} · fixed day` : where
}

function fromOf(task: Task): SheetOffer['from'] {
  if (!task.goalId || !task.goalLabel) return undefined
  const label = task.origin === 'weeklyTarget' ? `From ${task.goalLabel}'s weekly target` : `From ${task.goalLabel}`
  return { label, goalId: task.goalId }
}

// The task doesn't carry its item's weekday: a task not yet moved is on it (plan, decision 3).
function fixedDayNote(task: Task): string {
  if (task.placedByHand || task.plannedDay === null) return 'Moves this week only; it stays on its usual day.'
  const weekday = fromLocalDay(task.plannedDay).toLocaleDateString('en-US', { weekday: 'long' })
  return `Moves this week only; it stays on ${weekday}s.`
}

// A week wrapped up early is closed, yet its later days haven't come.
function dayHasCome(task: Task, today: string): boolean {
  return task.plannedDay === null || task.plannedDay <= today
}

// A day that hasn't come, or a week not yet open, can't be ticked (the brief, part A).
function notComeYet(task: Task, today: string, weekStatus: Week['status']): boolean {
  if (weekStatus === 'notOpen') return true
  if (task.plannedDay !== null) return task.plannedDay > today
  return task.week !== null && task.week > mondayOfDay(today)
}

function sameTime(a: TimeOfDay | null, b: TimeOfDay | null): boolean {
  return a?.kind === b?.kind && a?.time === b?.time
}
