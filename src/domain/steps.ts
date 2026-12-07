// A one-off goal's steps: its tasks, as the goal's page lists them (spec 031). Each row says where
// the step is; the count is worked out here from the steps as shown, so it agrees with the list
// before the queue sends (a display count, not a planning rule: ADR-008).
import { fromLocalDay, mondayOfDay } from '../api/dates.ts'
import type { Task } from '../api/types.ts'
import { edited, newTask, type Change } from './replay.ts'
import { checkedOff, inTheBank, isDone, placedOnDay, uncheckedOff } from './tasks.ts'
import { timeLabel } from './today.ts'

export type StepRow = {
  stepId: string
  title: string
  line?: string // where it is: its day, the bank or its due date; none while it waits, or once done
  done: boolean
  waiting: boolean // in no week yet, so it can be put on a day from its sheet
  tickable: boolean // waiting, or in a week that has started: the API refuses a later week's
}

export function stepRows(steps: Task[], today: string): StepRow[] {
  const thisWeek = mondayOfDay(today)
  return steps.map((step) => ({
    stepId: step.id,
    title: step.title,
    line: isDone(step) ? undefined : whereLine(step),
    done: isDone(step),
    waiting: step.week === null,
    tickable: step.week === null || step.week <= thisWeek,
  }))
}

// "3 of 6 done": the goal's steps as listed, dropped ones already left out by the API.
export function stepCount(steps: Task[]): string {
  return `${steps.filter(isDone).length} of ${steps.length} done`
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

function whereLine(step: Task): string | undefined {
  if (step.plannedDay) return step.timeOfDay ? `${shortDay(step.plannedDay)} ${timeLabel(step.timeOfDay)}` : shortDay(step.plannedDay)
  if (step.week !== null) return 'In the bank'
  return step.dueDate ? `Due ${shortDay(step.dueDate)}` : undefined
}

// "Wed, Dec 2"
function shortDay(day: string): string {
  return fromLocalDay(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}
