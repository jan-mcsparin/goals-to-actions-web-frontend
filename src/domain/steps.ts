// A one-off goal's steps: its tasks, as the goal's page lists them (spec 031). Each row says where
// the step is; the count is worked out here from the steps as shown, so it agrees with the list
// before the queue sends (a display count, not a planning rule: ADR-008).
import { fromLocalDay, mondayOfDay, weekAfter } from '../api/dates.ts'
import type { Task } from '../api/types.ts'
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

export function stepRows(steps: Task[], today: string): StepRow[] {
  const thisWeek = mondayOfDay(today)
  return steps.map((step) => ({
    stepId: step.id,
    title: step.title,
    line: isDone(step) ? 'Done' : whereLine(step, thisWeek),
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

// The queue's changes to this goal's steps, over the goal's last read (ADR-010).
export function replaySteps(steps: Task[], changes: Change[], goalId: string): Task[] {
  return changes.reduce((shown, change) => {
    switch (change.kind) {
      case 'checkOff':
        return withStep(shown, change.taskId, (step) => checkedOff(onTickedDay(step, change.checkOff.completedOn), change.checkOff))
      case 'uncheck':
        return withStep(shown, change.taskId, uncheckedOff)
      case 'place':
        return withStep(shown, change.taskId, (step) => placedOnDay({ ...step, week: mondayOfDay(change.day) }, change.day))
      case 'toBank':
        return withStep(shown, change.taskId, (step) => inTheBank({ ...step, week: step.week ?? change.week }))
      case 'later':
        return withStep(shown, change.taskId, (step) => ({ ...inTheBank(step), week: null }))
      case 'edit':
        return withStep(shown, change.taskId, (step) => edited(step, change.edit))
      case 'addTask':
        if (change.task.goalId !== goalId || shown.some((step) => step.id === change.taskId)) return shown
        return [...shown, newTask(change.taskId, change.task, change.goalLabel, change.place)]
      default:
        return shown
    }
  }, steps)
}

function withStep(steps: Task[], stepId: string, change: (step: Task) => Task): Task[] {
  return steps.map((step) => (step.id === stepId ? change(step) : step))
}

// A waiting step ticked off gets a done row on that day, as the API does.
function onTickedDay(step: Task, day: string): Task {
  return step.week === null ? { ...step, week: mondayOfDay(day), plannedDay: day } : step
}

function whereLine(step: Task, thisWeek: string): string {
  if (step.plannedDay) return step.timeOfDay ? `${shortDay(step.plannedDay)} ${timeLabel(step.timeOfDay)}` : shortDay(step.plannedDay)
  if (step.week === null) return step.dueDate ? `Not in a week yet · due ${shortDay(step.dueDate)}` : 'Not in a week yet'
  if (step.week <= thisWeek) return "In this week's bank"
  return step.week === weekAfter(thisWeek) ? "In next week's bank" : `In the bank, week of ${shortDay(step.week)}`
}

// "Wed, Dec 2"
function shortDay(day: string): string {
  return fromLocalDay(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}
