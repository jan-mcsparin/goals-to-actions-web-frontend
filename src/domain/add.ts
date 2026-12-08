// Rules for the Add sheet: what a new task sends, the line confirming it, how
// a goal's sentence splits, the Recurring tab's choices, and when a form is
// ready to save. Which week a new task goes in is the server's (ADR-008).
import { mondayOfDay } from '../api/dates.ts'
import { dateLabel } from './dateLabel.ts'
import type {
  Aspiration,
  Goal,
  GoalType,
  NewGoal,
  NewRecurringItem,
  NewTask,
  RecurringItem,
  RecurringItemEdit,
  SavedGoal,
  Schedule,
  Task,
  TimeOfDay,
  Week,
} from '../api/types.ts'
import { EMPTY_TARGET, isWithinGoal, parsedTarget, type TargetDraft } from './goalDetail.ts'
import { LAST_DAY, ordinal, repeatText, weekdayName, weekdaysOf, type Weekday } from './recurring.ts'
import { savedTargetLine } from './targets.ts'
import { newTask, predictedPlace } from './replay.ts'
import { LATER_LINE } from './steps.ts'
import type { SheetChange } from './taskSheet.ts'
import { isPlanned, weekOf } from './tasks'

// As the server placed it. One due beyond the open weeks waits with no week until its week opens.
// `currentWeek` is the phone's, or the one after once that's been wrapped up early.
export function taskConfirmation(
  task: Pick<Task, 'state' | 'plannedDay' | 'week'>,
  today: string,
  currentWeek = mondayOfDay(today),
): string {
  if (isPlanned(task)) return task.plannedDay === today ? 'Added to today.' : `Set for ${dateLabel(task.plannedDay!, today, 'short')}.`
  const week = weekOf(task)
  if (week === null) return "Saved. It joins the week it's due."
  if (week !== null && week > currentWeek) return `Saved for the week of ${dateLabel(week, today)}.`
  return "Added to this week's bank."
}

// A title, and on a day, the day.
export function taskReady(draft: Pick<TaskDraft, 'title' | 'placement' | 'day'>): boolean {
  if (draft.placement === 'onADay' && !draft.day) return false
  return draft.title.trim() !== ''
}

// Later: a one-off goal's step waiting on the goal, in no week (spec 113).
export type Placement = 'onToday' | 'inBank' | 'onADay' | 'later'

// Under When, what the choice does.
export const WHEN_LINES: Record<Placement, string> = {
  onToday: "It goes on today's list.",
  inBank: "It waits in this week's bank until you put it on a day.",
  onADay: 'It stays on that day, and the rest of the day is planned around it.',
  later: LATER_LINE,
}

// The Task form as typed. Empty strings are fields left blank. Day is On a day's; the time is On
// today's and On a day's, the due date the bank's. Each keeps what was typed when the choice changes.
export type TaskDraft = {
  title: string
  goalId: string
  dueDate: string
  timeOfDay: TimeOfDay | null
  placement: Placement
  day: string
}

export function emptyTaskDraft(placement: Placement): TaskDraft {
  return { title: '', goalId: '', dueDate: '', timeOfDay: null, placement, day: '' }
}

// Only what the chosen place shows is sent (#117). On today and On a day send their day and the
// time; the bank sends the due date; Later sends neither.
export function taskInput(draft: TaskDraft, today: string): NewTask {
  const input: NewTask = { title: draft.title }
  if (draft.goalId) input.goalId = draft.goalId
  if (draft.placement === 'onToday' || draft.placement === 'onADay') {
    input.day = draft.placement === 'onToday' ? today : draft.day
    if (draft.timeOfDay) input.timeOfDay = draft.timeOfDay
  } else if (draft.placement === 'inBank' && draft.dueDate) {
    input.dueDate = draft.dueDate
  }
  return input
}

// A goal's choice also has its line when another goal has the same label, to tell them apart,
// and its aspiration too when the line is the same as well.
export type Choice = { id: string; label: string; detail?: string }

// What the goal picker offers: active goals, by label.
export function goalChoices(goals: Goal[], aspirations: Aspiration[] = []): Choice[] {
  const active = goals.filter((goal) => goal.status === 'active')
  const sharing = (goal: Goal, same: (other: Goal) => boolean) => active.some((other) => other !== goal && same(other))
  const aspirationName = (goal: Goal) => aspirations.find((aspiration) => aspiration.id === goal.aspirationId)?.name ?? 'No aspiration'
  function detail(goal: Goal): string | undefined {
    if (!sharing(goal, (other) => other.label === goal.label)) return undefined
    if (!sharing(goal, (other) => other.label === goal.label && other.measurableLine === goal.measurableLine)) return goal.measurableLine
    return `${goal.measurableLine} · ${aspirationName(goal)}`
  }
  return active
    .map((goal) => {
      const shown = detail(goal)
      return { id: goal.id, label: goal.label, ...(shown && { detail: shown }) }
    })
    .sort((a, b) => a.label.localeCompare(b.label))
}

// A goal the picker doesn't offer, such as a paused one's page, starts with none.
export function withOfferedGoal(draft: TaskDraft, offered: Choice[]): TaskDraft {
  return draft.goalId === '' || offered.some((choice) => choice.id === draft.goalId) ? draft : { ...draft, goalId: '' }
}

// What the aspiration picker offers: active aspirations, in priority order.
export function aspirationChoices(aspirations: Aspiration[]): Choice[] {
  return aspirations
    .filter((aspiration) => aspiration.status === 'active')
    .sort((a, b) => a.position! - b.position!)
    .map(({ id, name }) => ({ id, label: name }))
}

// The picker's choice for creating an aspiration along with the goal.
export const NEW_ASPIRATION = 'new'

export type GoalDraft = {
  type?: GoalType
  label: string
  measurableLine: string
  // '' for none, an aspiration's id, or NEW_ASPIRATION.
  aspirationId: string
  newAspirationName: string
  baseline: string // not for one-off
  target: TargetDraft // building only
  startDate: string // quitting only; '' means today
  deadline: string
}

// How many a week starts at a real 3, not a placeholder (#117).
export const NEW_GOAL_TARGET: TargetDraft = { ...EMPTY_TARGET, sessions: '3' }

export function emptyGoalDraft(): GoalDraft {
  return {
    type: undefined,
    label: '',
    measurableLine: '',
    aspirationId: '',
    newAspirationName: '',
    baseline: '',
    target: NEW_GOAL_TARGET,
    startDate: '',
    deadline: '',
  }
}

// A type, a name and how you'll know, and for a building goal a whole weekly target (the API
// needs one). A deadline can't come before the start.
export function goalReady(draft: GoalDraft, today: string): boolean {
  if (!draft.type) return false
  if (!draft.label.trim() || !draft.measurableLine.trim()) return false
  if (draft.aspirationId === NEW_ASPIRATION && !draft.newAspirationName.trim()) return false
  if (draft.type === 'building' && !parsedTarget(draft.target)) return false
  return deadlineNote(draft, today) === undefined
}

// Why the deadline can't be saved, under its field; nothing when it can.
export function deadlineNote(draft: GoalDraft, today: string): string | undefined {
  const startDate = (draft.type === 'quitting' && draft.startDate) || today
  if (!draft.deadline || isWithinGoal(draft.deadline, { startDate })) return undefined
  return draft.type === 'quitting' ? "That's before the start date." : "That's already past."
}

// What the Add sheet sends to createGoal: only what the goal's type shows. A new
// aspiration is left out; useAdd saves it first and sends its id.
export function goalInput(draft: GoalDraft & { type: GoalType }, today: string): NewGoal {
  const input: NewGoal = { label: draft.label.trim(), measurableLine: draft.measurableLine.trim(), type: draft.type }
  if (draft.aspirationId && draft.aspirationId !== NEW_ASPIRATION) input.aspirationId = draft.aspirationId
  if (draft.type !== 'oneOff' && draft.baseline.trim()) input.baseline = draft.baseline.trim()
  if (draft.type === 'quitting') input.startDate = draft.startDate || today
  if (draft.deadline) input.deadline = draft.deadline
  const target = draft.type === 'building' ? parsedTarget(draft.target) : undefined
  if (target) input.weeklyTarget = target
  return input
}

// Shown over the new goal's page, where milestones (steps, for one-off) are added. A building goal
// added late in the week says first how many of its sessions fit.
export function goalConfirmation(saved: Pick<SavedGoal, 'type' | 'weeklyTarget' | 'sessionsThisWeek'>): string {
  const saying = savedTargetLine(saved) ?? 'Saved.'
  return `${saying} Add ${saved.type === 'oneOff' ? 'steps' : 'milestones'} when you're ready.`
}

export type AspirationDraft = { name: string; why: string }

// What an aspiration is, under the Aspiration form's fields (#117).
export const ASPIRATION_LINE = 'Who you want to be, or what you want your life to have. You’ll add goals under it next.'

export function aspirationReady(draft: AspirationDraft): boolean {
  return draft.name.trim() !== ''
}

// The Recurring tab's pickers. A flexible option's value names its schedule
// ("flexible:3:week"), read back by flexibleScheduleOf.
export type RepeatOption = { value: string; label: string }

function optionValue(schedule: Schedule): string {
  switch (schedule.kind) {
    case 'weekly':
      return `weekly:${weekdaysOf(schedule).join(',')}`
    case 'monthly':
      return `monthly:${schedule.dayOfMonth}`
    case 'flexible':
      return `flexible:${schedule.times}:${schedule.period}`
  }
}

// Weeks start Monday, so Sunday comes last.
const WEEKDAYS: Weekday[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

// Every week: a toggle for each day, "Mon" to "Sun".
export const WEEKDAY_CHOICES: { weekday: Weekday; label: string }[] = WEEKDAYS.map((weekday) => ({
  weekday,
  label: weekdayName(weekday).slice(0, 3),
}))

// A day turned on or off, kept in week order. The last day on stays on.
export function toggleWeekday(weekdays: Weekday[], weekday: Weekday): Weekday[] {
  if (!weekdays.includes(weekday)) return WEEKDAYS.filter((day) => day === weekday || weekdays.includes(day))
  return weekdays.length === 1 ? weekdays : weekdays.filter((day) => day !== weekday)
}

// Every month: "1st" to "30th", then "Last day" (the 31st, which a shorter month has on its last).
export const MONTH_DAY_OPTIONS: RepeatOption[] = Array.from({ length: LAST_DAY }, (_, index) => index + 1).map((day) => ({
  value: String(day),
  label: day === LAST_DAY ? 'Last day' : ordinal(day),
}))

export function monthDayNote(dayOfMonth: number): string | undefined {
  return dayOfMonth > 28 && dayOfMonth < LAST_DAY ? 'In shorter months, the last day.' : undefined
}

const FLEXIBLE_SCHEDULES: Schedule[] = [
  ...[1, 2, 3, 4, 5, 6].map((times) => ({ kind: 'flexible', times, period: 'week' }) as const),
  { kind: 'flexible', times: 1, period: 'twoWeeks' },
  { kind: 'flexible', times: 1, period: 'month' },
]

// Labelled as the schedule reads: "3 times a week".
export const FLEXIBLE_OPTIONS: RepeatOption[] = FLEXIBLE_SCHEDULES.map((schedule) => ({
  value: optionValue(schedule),
  label: repeatText(schedule),
}))

const SCHEDULES_BY_VALUE = new Map(FLEXIBLE_SCHEDULES.map((schedule) => [optionValue(schedule), schedule]))

// A flexible option's value back as the schedule it stands for.
export function flexibleScheduleOf(value: string): Schedule {
  const schedule = SCHEDULES_BY_VALUE.get(value)
  if (!schedule) throw new Error(`Unknown repeat: ${value}`)
  return { ...schedule }
}

export function recurringReady(draft: { name: string }): boolean {
  return draft.name.trim() !== ''
}

// Every picker keeps its choice, so switching between Fixed day and Flexible, or every week
// and every month, loses nothing. An empty aspirationId means Keep life running. fromGoalId is
// set when a reached goal's practice is kept going, and isn't shown.
export type RecurringDraft = {
  name: string
  fixedDay: boolean
  every: 'week' | 'month'
  weekdays: Weekday[]
  dayOfMonth: number
  flexible: string
  aspirationId: string
  fromGoalId?: string
}

export function emptyRecurringDraft(aspirationId = ''): RecurringDraft {
  return {
    name: '',
    fixedDay: true,
    every: 'week',
    weekdays: ['monday'],
    dayOfMonth: 1,
    flexible: FLEXIBLE_OPTIONS[0].value,
    aspirationId,
  }
}

// An aspiration the picker doesn't offer, such as a reached goal's that has since been
// retired, can't take a new item, so the form selects none.
export function withOfferedAspiration(draft: RecurringDraft, offered: Choice[]): RecurringDraft {
  const isOffered = draft.aspirationId === '' || offered.some((choice) => choice.id === draft.aspirationId)
  return isOffered ? draft : { ...draft, aspirationId: '' }
}

// It can be due from today: the plan places it on its first day from here.
export function recurringInput(draft: RecurringDraft, today: string): NewRecurringItem {
  return {
    name: draft.name.trim(),
    aspirationId: draft.aspirationId || null,
    schedule: draft.fixedDay ? fixedSchedule(draft) : flexibleScheduleOf(draft.flexible),
    startsOn: today,
    ...(draft.fromGoalId && { fromGoalId: draft.fromGoalId }),
  }
}

// An item as the form shows it, to edit. The pickers it doesn't use keep their defaults, so
// switching between Fixed day and Flexible, or week and month, starts somewhere.
export function recurringDraftOf(item: RecurringItem): RecurringDraft {
  const empty = emptyRecurringDraft(item.aspirationId ?? '')
  const { schedule } = item
  const draft = { ...empty, name: item.name }
  switch (schedule.kind) {
    case 'weekly':
      return { ...draft, weekdays: weekdaysOf(schedule) }
    case 'monthly':
      return { ...draft, every: 'month', dayOfMonth: schedule.dayOfMonth }
    case 'flexible':
      return { ...draft, fixedDay: false, flexible: optionValue(schedule) }
  }
}

function fixedSchedule(draft: RecurringDraft): Schedule {
  return draft.every === 'week' ? { kind: 'weekly', weekdays: draft.weekdays } : { kind: 'monthly', dayOfMonth: draft.dayOfMonth }
}

// Sent whole. The start stays as the item has it: the API doesn't need a new one when the
// day changes. The goal it came from isn't part of an edit.
export function recurringEditInput(draft: RecurringDraft, item: Pick<RecurringItem, 'startsOn'>): RecurringItemEdit {
  const { name, aspirationId, schedule } = recurringInput(draft, item.startsOn)
  return { name, aspirationId, schedule, startsOn: item.startsOn }
}

// Named, and different from the item in its name, repeat or aspiration.
export function recurringEditReady(draft: RecurringDraft, item: RecurringItem): boolean {
  if (!recurringReady(draft)) return false
  const edit = recurringEditInput(draft, item)
  return (
    edit.name !== item.name ||
    edit.aspirationId !== item.aspirationId ||
    optionValue(edit.schedule) !== optionValue(item.schedule)
  )
}

export const RECURRING_CONFIRMATION = "Added. It will show up in the plan when it's next due."

// A new step under the goal, as queued changes (spec 113). The API puts a step with no day and no
// due date nowhere: it waits. So In the bank adds it, then sends it to this week's bank, carrying
// it so the bank shows it at once (decision 1); with a due date in an open week, it lands in that
// week's bank by itself.
export function stepChanges(
  draft: TaskDraft,
  ids: { taskId: string; goalId: string; goalLabel: string },
  current: Week | undefined,
  today: string,
): SheetChange[] {
  const task = { ...taskInput(draft, today), goalId: ids.goalId }
  const waits = draft.placement === 'later' || (draft.placement === 'inBank' && !task.dueDate)
  const place = waits ? null : predictedPlace(task, current, today)
  const added: SheetChange = { kind: 'addTask', taskId: ids.taskId, task, goalLabel: ids.goalLabel, place }
  if (draft.placement !== 'inBank' || place) return [added]
  const week = current?.week ?? mondayOfDay(today)
  return [added, { kind: 'toBank', taskId: ids.taskId, week, task: newTask(ids.taskId, task, ids.goalLabel, null) }]
}
