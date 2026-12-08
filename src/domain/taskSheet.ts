// The task sheet (spec 112): what it offers for a task, and what Save and Swap send. The sheet
// renders this; the hooks queue what it returns. No React.
import { addDays, fromLocalDay, mondayOfDay, toLocalDay, weekAfter, weekForDay } from '../api/dates.ts'
import type { Task, TimeOfDay, Week } from '../api/types.ts'
import { dateLabel } from './dateLabel.ts'
import type { Change } from './replay.ts'
import { stepHeading, type StepPlace } from './steps.ts'
import { isDone } from './tasks.ts'

export const PAST_DAY_NOTE = 'This day has passed. Tick it off if you did it.'

export type SheetContext = {
  today: string
  // The status of the week the task is shown in.
  weekStatus: Week['status']
  // The bank tasks a swap can draw from, in the order to list them.
  swapSources: Task[]
  // A one-off goal's step opened on its goal's page: its place in the hand order (spec 113).
  step?: StepPlace
  // The current week: the phone's, or the one after once that's been wrapped up early.
  thisWeek?: string
}

export type WhenOffer = {
  // Whether In the bank is offered beside On a day.
  bank: boolean
  // Whether Later is offered: a step, on its goal's page.
  later: boolean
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
  // A step's place, for Order ↑ ↓.
  order?: StepPlace
}

// What the sheet's fields hold.
export type Draft = {
  title: string
  dueDate: string | null
  timeOfDay: TimeOfDay | null
  // Later: a step waiting on its goal, in no week.
  when: 'day' | 'bank' | 'later'
  day: string | null
}

// A change as the sheet makes it: the hook gives it its id.
export type SheetChange = Change extends infer C ? (C extends Change ? Omit<C, 'id'> : never) : never

export function offers(task: Task, { today, weekStatus, swapSources, step, thisWeek = mondayOfDay(today) }: SheetContext): SheetOffer {
  const base = step ? { heading: stepHeading(step), from: undefined } : { heading: headingOf(task), from: fromOf(task) }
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
    canTick: !notComeYet(task, today, weekStatus, thisWeek),
    ...(task.fixedDay && { note: fixedDayNote(task) }),
    when: {
      bank: !task.fixedDay && !notOpen,
      // The API sends a step Later only from an open week.
      later: step !== undefined && !notOpen,
      // A later week's own task waits for its Monday; one in the current week can go on any day
      // from today on, a leftover day after a mid-week wrap-up included (spec 118).
      min: task.week && !byHand && task.week > thisWeek ? task.week : today,
      max: byHand || !task.week ? undefined : toLocalDay(addDays(fromLocalDay(task.week), 6)),
    },
    swap: onDay && !task.fixedDay && !notOpen && !step ? swapSources : [],
    drop: byHand ? 'Not doing it' : 'Not this time',
    canDelete: byHand,
    ...(step && { order: step }),
  }
}

// A step's sheet on its goal's page. Only an active goal's steps are changed or ticked there; a
// paused, reached or ended goal's step can still be deleted, as before (spec 113).
export function stepOffer(step: Task, context: SheetContext, goalActive: boolean): SheetOffer {
  const offer = offers(step, context)
  // Order for every step of an active goal, done or on a past day too: where it sits in the list.
  if (goalActive) return { ...offer, order: context.step }
  return { ...offer, editable: false, canTick: false, when: null, swap: [], drop: null, order: undefined, note: undefined }
}

// The status of a step's week, as its goal's page knows it: one waiting or in this week counts as
// open; one in next week, open once next week is (spec 113).
export function stepWeekStatus(step: Task, thisWeek: string, nextWeekOpen: boolean): Week['status'] {
  if (step.week === null || step.week <= thisWeek) return 'open'
  return step.week === weekAfter(thisWeek) && nextWeekOpen ? 'open' : 'notOpen'
}

export function draftOf(task: Task): Draft {
  return {
    title: task.title,
    dueDate: task.dueDate,
    timeOfDay: task.timeOfDay,
    when: task.plannedDay !== null ? 'day' : task.week === null ? 'later' : 'bank',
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
): { changes: SheetChange[]; message?: string; day?: string } {
  const changes: SheetChange[] = []
  const title = draft.title.trim() || task.title
  // Sending a step Later clears its due date: a dated step would join its due week on its own
  // (spec 113, decision 2). One already waiting keeps the date it has.
  const dueDate = draft.when === 'later' && task.week !== null ? null : draft.dueDate
  if (title !== task.title || dueDate !== task.dueDate || !sameTime(draft.timeOfDay, task.timeOfDay)) {
    changes.push({
      kind: 'edit',
      taskId: task.id,
      edit: { title, dueDate, timeOfDay: draft.timeOfDay },
    })
  }
  const edited = { ...task, title, dueDate, timeOfDay: draft.timeOfDay }
  const move = moveFor(edited, draft, today, thisWeek)
  if (move) changes.push(move.change)
  return {
    changes,
    message: move?.message ?? (changes.length > 0 ? 'Saved.' : undefined),
    ...(move?.day && { day: move.day }),
  }
}

// What a save sends, the line saying where the task went, and the day that line names, if any:
// tapping the line opens it (L6).
type Move = { change: SheetChange; message: string; day?: string }

// Picking a bank task swaps at once. One from another week's bank names it, and is carried so
// the day's week shows it before the server answers.
export function swapFor(task: Task, bankTask: Task, today: string): Move & { day: string } {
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
    message: `Swapped: ${bankTask.title} is on ${dateLabel(day, today, 'short')}.`,
    day,
  }
}

function moveFor(
  task: Task,
  draft: Draft,
  today: string,
  thisWeek: string,
): Move | undefined {
  const week = task.week
  if (draft.when === 'later') {
    return week === null ? undefined : { change: { kind: 'later', taskId: task.id }, message: 'Saved for later.' }
  }
  if (week === null) return waitingMoveFor(task, draft, today, thisWeek)
  if (draft.when === 'bank') {
    if (task.plannedDay === null) return undefined
    const which = week === thisWeek ? 'this' : 'next'
    return { change: { kind: 'toBank', taskId: task.id, week }, message: `In ${which} week's bank.` }
  }
  if (draft.day === null || draft.day === task.plannedDay) return undefined
  const otherWeek = weekForDay(draft.day, thisWeek) !== week
  return {
    change: { kind: 'place', taskId: task.id, week, day: draft.day, ...(otherWeek && { task }) },
    message: `Moved to ${dateLabel(draft.day, today, 'short')}.`,
    day: draft.day,
  }
}

// A waiting step goes to this week's bank, or onto a day; it carries itself, so the week it lands
// in shows it before the server answers.
function waitingMoveFor(
  task: Task,
  draft: Draft,
  today: string,
  thisWeek: string,
): Move | undefined {
  if (draft.when === 'bank') {
    return { change: { kind: 'toBank', taskId: task.id, week: thisWeek, task }, message: "In this week's bank." }
  }
  if (draft.day === null) return undefined
  return {
    change: { kind: 'place', taskId: task.id, week: thisWeek, day: draft.day, task },
    message: `Set for ${dateLabel(draft.day, today, 'short')}.`,
    day: draft.day,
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
function notComeYet(task: Task, today: string, weekStatus: Week['status'], thisWeek: string): boolean {
  if (weekStatus === 'notOpen') return true
  if (task.plannedDay !== null) return task.plannedDay > today
  return task.week !== null && task.week > thisWeek
}

function sameTime(a: TimeOfDay | null, b: TimeOfDay | null): boolean {
  return a?.kind === b?.kind && a?.time === b?.time
}
