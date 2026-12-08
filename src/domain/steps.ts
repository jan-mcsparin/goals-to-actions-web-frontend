// A one-off goal's steps: its tasks, as the goal's page lists them (spec 031). Each row says where
// the step is; the count is worked out here from the steps as shown, so it agrees with the list
// before the queue sends (a display count, not a planning rule: ADR-008).
import { mondayOfDay, weekAfter, weekDoneIn, weekForDay } from '../api/dates.ts'
import { dateLabel } from './dateLabel.ts'
import type { Task, Week } from '../api/types.ts'
import { edited, newTask, type Change } from './replay.ts'
import { checkedOff, inTheBank, isDone, placedOnDay, uncheckedOff } from './tasks.ts'
import { ordinal } from './recurring.ts'
import { timeLabel } from './today.ts'

// Said under Later, in the task sheet and Add step (spec 113).
export const LATER_LINE = 'It waits on the goal until you put it in a week or on a day.'

export type StepRow = {
  stepId: string
  title: string
  line: string // where it is: its day, this or next week's bank, not in a week yet, or Done
  done: boolean
  waiting: boolean // in no week yet, so it can be put on a day from its sheet
  tickable: boolean // waiting, or in a week that has started: the API refuses a later week's
}

// `thisWeek` is the current week: the phone's, or the one after once that's been wrapped up early.
export function stepRows(steps: Task[], today: string, thisWeek = mondayOfDay(today)): StepRow[] {
  return steps.map((step) => ({
    stepId: step.id,
    title: step.title,
    line: isDone(step) ? 'Done' : whereLine(step, today, thisWeek),
    done: isDone(step),
    waiting: step.week === null,
    tickable: step.week === null || step.week <= thisWeek,
  }))
}

// "3 of 6 done": the goal's steps as listed, dropped ones already left out by the API.
export function stepCount(steps: Task[]): string {
  if (steps.length === 0) return 'No steps yet'
  return `${steps.filter(isDone).length} of ${steps.length} done`
}

// Where a step is in the goal's hand order, done ones included: "Step 4 of 5" and "4th of 5".
export type StepPlace = { place: number; of: number }

export function stepPlace(steps: Pick<Task, 'id'>[], stepId: string): StepPlace | undefined {
  const index = steps.findIndex((step) => step.id === stepId)
  return index === -1 ? undefined : { place: index + 1, of: steps.length }
}

export function stepHeading({ place, of }: StepPlace): string {
  return `Step ${place} of ${of}`
}

export function orderLine({ place, of }: StepPlace): string {
  return `${ordinal(place)} of ${of}`
}

// Every step's id with this one moved one place up or down; none when it can't move that way.
export function reordered(steps: Pick<Task, 'id'>[], stepId: string, direction: 'up' | 'down'): string[] | undefined {
  const ids = steps.map((step) => step.id)
  const from = ids.indexOf(stepId)
  const to = direction === 'up' ? from - 1 : from + 1
  if (from === -1 || to < 0 || to >= ids.length) return undefined
  ;[ids[from], ids[to]] = [ids[to], ids[from]]
  return ids
}

// The current week as stored, for the week a step lands in: its days start before its Monday
// after a mid-week wrap-up (spec 118).
export type CurrentWeek = { week: string; days: Pick<Week['days'][number], 'day'>[] }

// The queue's changes to a goal's tasks (its steps), over the goal's last read (ADR-010). With
// no goal, the same for the tasks under none (Keep life running's To do).
export function replayTasks(tasks: Task[], changes: Change[], goalId: string | null, current?: CurrentWeek): Task[] {
  return changes.reduce((shown, change) => {
    switch (change.kind) {
      case 'checkOff':
        return withStep(shown, change.taskId, (step) =>
          checkedOff(onTickedDay(step, change.checkOff.completedOn, current), change.checkOff),
        )
      case 'uncheck':
        return withStep(shown, change.taskId, uncheckedOff)
      case 'place':
        return withStep(shown, change.taskId, (step) =>
          placedOnDay({ ...step, week: current ? weekForDay(change.day, current.week) : mondayOfDay(change.day) }, change.day),
        )
      case 'toBank':
        return withStep(shown, change.taskId, (step) => inTheBank({ ...step, week: step.week ?? change.week }))
      case 'later':
        return withStep(shown, change.taskId, (step) => ({ ...inTheBank(step), week: null }))
      case 'edit':
        return withStep(shown, change.taskId, (step) => edited(step, change.edit))
      case 'addTask':
        if ((change.task.goalId ?? null) !== goalId || shown.some((step) => step.id === change.taskId)) return shown
        return [...shown, newTask(change.taskId, change.task, change.goalLabel, change.place)]
      default:
        return shown
    }
  }, tasks)
}

function withStep(steps: Task[], stepId: string, change: (step: Task) => Task): Task[] {
  return steps.map((step) => (step.id === stepId ? change(step) : step))
}

// A waiting step ticked off gets a done row on that day, in the week the API puts it in.
function onTickedDay(step: Task, day: string, current: CurrentWeek | undefined): Task {
  if (step.week !== null) return step
  const week = current ? weekDoneIn(day, current.week, current.days[0]?.day ?? current.week) : mondayOfDay(day)
  return { ...step, week, plannedDay: day }
}

function whereLine(step: Task, today: string, thisWeek: string): string {
  if (step.plannedDay) return step.timeOfDay ? `${dateLabel(step.plannedDay, today, 'short')} ${timeLabel(step.timeOfDay)}` : dateLabel(step.plannedDay, today, 'short')
  if (step.week === null) return step.dueDate ? `Not in a week yet · due ${dateLabel(step.dueDate, today, 'short')}` : 'Not in a week yet'
  if (step.week <= thisWeek) return "In this week's bank"
  return step.week === weekAfter(thisWeek) ? "In next week's bank" : `In the bank, week of ${dateLabel(step.week, today, 'short')}`
}

