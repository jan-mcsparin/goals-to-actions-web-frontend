// The functions screens and hooks call. They read the in-memory mock store,
// except that with the switch on real (mode.ts) the ones on the API call it
// instead (realAspirations.ts, realGoals.ts, realPlan.ts), with the same
// signatures.
import { addDays, fromLocalDay, mondayOf, toLocalDay, weekAfter, weekDoneIn, weekForDay } from './dates.ts'
import { checkedOff, inTheBank, isDone, isInBank, isPlanned, placedOnDay, uncheckedOff } from '../domain/tasks.ts'
import { isWithinGoal, MOST_SESSIONS, nextMilestone, pushedDates } from '../domain/goalDetail.ts'
import { MOST_AMOUNT, MOST_UNIT_LENGTH } from '../domain/targets.ts'
import { canMove } from '../domain/replan.ts'
import { isIntensity } from '../domain/settings.ts'
import { NotFoundError, RefusedError, SignedOutError } from './errors.ts'
import { newDeviceId } from './ids.ts'
import { placedByDate, reorderAllowed } from './mockMilestones.ts'
import type { StoredCheckIn, StoredGoal, StoredMilestone, StoredTask } from './mockData.ts'
import { store } from './mockStore.ts'
import { checkInsIn, countsOf, dayCountsOf, deadlinesIn, expectedCounts, occurrencesIn, weekDays } from './mockWeek.ts'
import { realApi } from './mode.ts'
import * as real from './realAspirations.ts'
import * as realGoals from './realGoals.ts'
import * as realPlan from './realPlan.ts'
import * as realSettings from './realSettings.ts'
import type {
  AddChoices,
  Aspiration,
  AspirationDetail,
  AspirationsOverview,
  CheckOff,
  ComingUpRead,
  Goal,
  GoalDetail,
  GoalEdit,
  GoalStatus,
  Intensity,
  ListedGoal,
  PlanNextWeek,
  Milestone,
  MilestoneEdit,
  Move,
  QuitDay,
  QuitRecord,
  NewAspiration,
  NewGoal,
  NewRecurringItem,
  NewTask,
  RecurringItem,
  RecurringItemEdit,
  Replanned,
  SavedGoal,
  Swap,
  TaskEdit,
  Settings,
  StillMattersAnswer,
  Task,
  Upkeep,
  UrgeLevel,
  Week,
  WeekGoal,
  WeekQuitGoal,
  WeeklyTarget,
  WeekProgress,
  WeeklyTargetInput,
} from './types.ts'

export { NotFoundError, RefusedError, SignedOutError }

// Keeps the moment and day it's given: they're what the phone saw at the tap.
export async function checkOffTask(taskId: string, checkOff: CheckOff): Promise<Task> {
  if (realApi) return realPlan.checkOffTask(taskId, checkOff)
  const task = findTask(taskId)
  if (task.state === 'dropped') throw new RefusedError("A dropped task can't be checked off.")
  if (task.week !== null && task.week > thisWeek()) throw new RefusedError("Can't check off a task in a week that hasn't started")
  // A waiting step ticked on its goal's page gets a done row on that day, as the API does.
  if (task.week === null) {
    const week = weekDoneIn(checkOff.completedOn, thisWeek(), firstDayOf(thisWeek()))
    Object.assign(task, { week, plannedDay: checkOff.completedOn })
  }
  replaceTask(task, checkedOff(task, checkOff))
  return taskOut(task)
}

export async function uncheckTask(taskId: string): Promise<Task> {
  if (realApi) return realPlan.uncheckTask(taskId)
  const task = findTask(taskId)
  if (task.state !== 'done') throw new RefusedError(`Task ${taskId} is not done`)

  replaceTask(task, uncheckedOff(task))
  if (task.week !== null && task.week < thisWeek()) endWithItsWeek(task, thisWeek())
  return taskOut(task)
}

// The ending closing gives a task left open: carried over into the week after, as the API keeps
// it (its row in the week it left, rolled over), or lapsed.
function endWithItsWeek(task: StoredTask, into: string) {
  if (atCloseOf(task) !== 'carriesOver') {
    task.state = 'lapsed'
    return
  }
  const rolledFrom = [...(task.rolledFrom ?? []), { week: task.week!, plannedDay: task.plannedDay }]
  Object.assign(task, { week: into, plannedDay: null, placedByHand: false, carriedOver: task.carriedOver + 1, rolledFrom })
}

// Any week, as the API reads it. A past week is closed, with its lapsed tasks; the current one
// and an open next week are open; a later week hasn't opened, and shows only what's known: tasks
// placed on it by hand, fixed-day items, check-ins and deadlines (the mock keeps next week's
// tasks ready before then). Counts are actual once a week has opened, else expected, roughly.
export async function getWeek(asked?: string): Promise<Week> {
  if (realApi) return realPlan.getWeek(asked)
  const week = asked ?? thisWeek()
  const current = thisWeek()
  const open = nextWeekOpen()
  const status: Week['status'] =
    week < current ? 'closed' : week === current || (open && week === weekAfter(current)) ? 'open' : 'notOpen'

  const inWeek = store.tasks.filter((task) => task.week === week)
  const tasks =
    status === 'notOpen'
      ? shown(inWeek.filter((task) => task.origin === 'byHand' && task.placedByHand))
      : status === 'closed'
        ? closedWeekTasks(week, inWeek)
        : shown(inWeek)
  return structuredClone({
    week,
    isCurrent: week === current,
    nextWeekOpen: open,
    status,
    firstWeek: firstWeek(),
    counts:
      status === 'notOpen'
        ? expectedCounts(store, week, tasks, (goalId) => targetIn(goalId, week)?.sessions ?? 0)
        : countsOf(tasks),
    tasks,
    goals: status === 'notOpen' ? [] : weekGoals(week, tasks),
    days: dayMarks(week, tasks, status !== 'notOpen'),
    occurrences: status === 'notOpen' ? occurrencesIn(store, week) : [],
    checkIns: checkInsIn(store, week, firstDayOf(week)),
    deadlines: deadlinesIn(store, week, firstDayOf(week)),
    quittingGoals: weekQuitGoals(week),
    nextUp: week === current ? nextUpAfter(toLocalDay(new Date())) : null,
    plannedOn: week === weekAfter(current) && store.plannedNext?.week === week ? store.plannedNext.on : null,
  })
}

// The 12 weeks after the current one, as the API reads them (spec 083): each week's status,
// counts and markers as getWeek gives them, and its dated tasks.
export async function getComingUp(): Promise<ComingUpRead> {
  if (realApi) return realPlan.getComingUp()
  const dated = datedTasks()
  const read = await Promise.all(
    comingUpWeeks().map(async (week) => {
      const { status, counts, checkIns, deadlines } = await getWeek(week)
      const days = weekDays(week)
      const tasks = dated.filter(({ day }) => days.includes(day)).map(({ task }) => task)
      return { week, status: status === 'open' ? ('open' as const) : ('notOpen' as const), counts, tasks, checkIns, deadlines }
    }),
  )
  const oneOffGoalIds = store.goals.filter((goal) => goal.type === 'oneOff').map((goal) => goal.id)
  return structuredClone({ weeks: read, oneOffGoalIds })
}

function comingUpWeeks(): string[] {
  const weeks = [weekAfter(thisWeek())]
  while (weeks.length < 12) weeks.push(weekAfter(weeks[weeks.length - 1]))
  return weeks
}

// The next hand-added task set to a day or due after today, through Coming up's last week.
function nextUpAfter(today: string): Task | null {
  const through = toLocalDay(addDays(fromLocalDay(comingUpWeeks()[11]), 6))
  return datedTasks().find(({ day }) => day > today && day <= through)?.task ?? null
}

// Open tasks added by hand, under no goal or an active one, each on its planned day or else its
// due date; by day, then time.
function datedTasks(): { task: Task; day: string }[] {
  return store.tasks
    .flatMap((task) => {
      const goal = store.goals.find((candidate) => candidate.id === task.goalId)
      const day = task.plannedDay ?? task.dueDate
      const listed = task.origin === 'byHand' && isWaiting(task) && (!goal || goal.status === 'active')
      return listed && day ? [{ task: taskOut(task), day }] : []
    })
    .sort((a, b) => a.day.localeCompare(b.day) || timeOf(a.task).localeCompare(timeOf(b.task)))
}

// Untimed tasks after timed ones on a day.
function timeOf(task: Task): string {
  return task.timeOfDay?.time ?? '99:99'
}

// Done, still open, lapsed, and rolled over to a later week, each as the week ended it.
function closedWeekTasks(week: string, tasks: StoredTask[]): Task[] {
  const lapsed = tasks.filter((task) => task.state === 'lapsed' && !task.setAside)
  const rolled = store.tasks.flatMap((task) => {
    const from = task.rolledFrom?.find((entry) => entry.week === week)
    return from ? [{ ...taskOut(task), week, plannedDay: from.plannedDay, weekOutcome: 'rolledOver' as const }] : []
  })
  return [
    ...shown(tasks),
    ...lapsed.map((task) => ({ ...taskOut(task), weekOutcome: 'lapsed' as const })),
    ...rolled,
  ]
}

function firstWeek(): string | null {
  return store.tasks.flatMap((task) => (task.week ? [task.week] : [])).sort()[0] ?? null
}

// The current week's goals, as its read sends them.
function currentWeekGoals(): WeekGoal[] {
  const week = thisWeek()
  return weekGoals(week, shown(store.tasks.filter((task) => task.week === week)))
}

function weekGoals(week: string, tasks: Task[]): WeekGoal[] {
  return store.goals.flatMap((goal) => {
    const weeklyTarget = targetIn(goal.id, week)
    if (goal.status !== 'active' || goal.type !== 'building' || !weeklyTarget) return []
    const progress = progressAgainst(weeklyTarget, tasks.filter((task) => task.goalId === goal.id))
    return [{ id: goal.id, label: goal.label, aspiration: aspirationOf({ goalId: goal.id }), weeklyTarget, progress }]
  })
}

// A count is the goal's tasks done; an amount is the values logged on them, out of the amount.
function progressAgainst(target: WeeklyTarget, goalTasks: Task[]): WeekProgress {
  const done = goalTasks.filter(isDone)
  if (target.kind === 'amount') return { done: roundedSum(done.map((task) => task.valueLogged ?? 0)), of: target.amount! }
  return { done: done.length, of: target.sessions }
}

// Two places, as the API's numeric sum reads: 3.1 + 4.5 is 7.6, not 7.6000000000000005.
function roundedSum(values: number[]): number {
  return Math.round(values.reduce((total, value) => total + value, 0) * 100) / 100
}

// This week's progress for an active building goal with a target this week; null otherwise.
function weekProgressOf(goal: StoredGoal): WeekProgress | null {
  return currentWeekGoals().find((weekGoal) => weekGoal.id === goal.id)?.progress ?? null
}

// Tasks a day holds at each intensity, as the API counts them: open or done, on the day.
const CAPS: Record<Intensity, number> = { easingOff: 3, normal: 4, goingHard: 6 }

function dayMarks(week: string, tasks: Task[], counted: boolean): Week['days'] {
  const cap = CAPS[store.settings.intensity]
  return weekDays(week, firstDayOf(week)).map((day) => ({
    day,
    cap,
    full: tasks.filter((task) => task.plannedDay === day).length >= cap,
    counts: counted ? dayCountsOf(tasks, day) : null,
  }))
}

// Opens next week now, on any day of the current week, as the API does: its recurring work is
// placed (the mock keeps it ready) and this week is untouched. Only next week; sent again, it
// returns the week as it is.
export async function planNextWeek(week: string): Promise<Week> {
  if (realApi) return realPlan.planNextWeek(week)
  if (week !== weekAfter(thisWeek())) throw new RefusedError('Only next week can be planned')
  if (!nextWeekOpen()) store.plannedNext = { week, on: toLocalDay(new Date()) }
  return getWeek(week)
}

// Closes the current week early, once next week is open, as the API does: what carries over
// goes to next week's bank, the rest ends, and next week becomes the current one. Sent again,
// it changes nothing.
export async function wrapUpWeek(week: string): Promise<Week> {
  if (realApi) return realPlan.wrapUpWeek(week)
  const current = thisWeek()
  if (week < current) return getWeek()
  if (week > current) throw new Error('Only the current week can be wrapped up')
  if (!nextWeekOpen()) throw new Error('A week can be wrapped up once next week is open')

  const next = weekAfter(current)
  for (const task of store.tasks.filter((candidate) => candidate.week === week && isWaiting(candidate))) {
    endWithItsWeek(task, next)
  }
  store.closedThrough = week
  // Wrapped up before its Sunday ended, the rest of its days belong to the new week.
  const today = toLocalDay(new Date())
  if (today < next) store.leftoverFrom[next] ??= today
  return getWeek()
}

// Places the app's own recurring work again, as the API's re-plan does (spec 123), more
// simply: each goal's or item's tasks spread one a day over the days left, those already on a
// chosen day staying put. This week from tomorrow (or today), next week once planned, whole.
export async function replanWeek(week: string, includeToday: boolean): Promise<Replanned> {
  if (realApi) return realPlan.replanWeek(week, includeToday)
  const firstDay = replanFrom(week, includeToday)
  const candidates = store.tasks.filter(
    (task) =>
      task.week === week && isWaiting(task) && canMove(taskOut(task)) && (task.plannedDay === null || task.plannedDay >= firstDay),
  )
  const days = weekDays(week).filter((day) => day >= firstDay)
  const moves: Move[] = []
  const groups = new Map<string, StoredTask[]>()
  for (const task of candidates) {
    const owner = task.goalId ?? task.recurringItemId ?? task.id
    groups.set(owner, [...(groups.get(owner) ?? []), task])
  }
  for (const group of groups.values()) {
    if (days.length === 0) continue
    const step = Math.max(1, Math.floor(days.length / group.length))
    const chosen = group.slice(0, days.length).map((_, n) => days[n * step])
    const left = [...chosen]
    const staying = group.filter((task) => {
      const at = task.plannedDay === null ? -1 : left.indexOf(task.plannedDay)
      if (at >= 0) left.splice(at, 1)
      return at >= 0
    })
    for (const task of group.filter((candidate) => !staying.includes(candidate))) {
      const day = left.shift()
      if (day === undefined) break
      moves.push({ taskId: task.id, fromDay: task.plannedDay, toDay: day })
      task.plannedDay = day
    }
  }
  return { week: await getWeek(week), moves }
}

function replanFrom(week: string, includeToday: boolean): string {
  const today = toLocalDay(new Date())
  if (week === thisWeek()) {
    const from = includeToday ? today : toLocalDay(addDays(fromLocalDay(today), 1))
    return from > week ? from : week
  }
  if (week === weekAfter(thisWeek()) && nextWeekOpen()) return week
  throw new RefusedError('Only this week, or next week once planned, can be re-planned')
}

// Puts each back if it's still where the re-plan put it, open and not placed by hand since,
// and never on a day before today.
export async function undoReplan(week: string, moves: Move[]): Promise<Week> {
  if (realApi) return realPlan.undoReplan(week, moves)
  const today = toLocalDay(new Date())
  for (const move of moves) {
    const task = store.tasks.find((candidate) => candidate.id === move.taskId && candidate.week === week)
    if (!task || !isWaiting(task) || task.placedByHand || task.plannedDay !== move.toDay) continue
    if (move.fromDay !== null && move.fromDay < today) continue
    task.plannedDay = move.fromDay
  }
  return getWeek(week)
}

// Keep it, put it on a day, or drop it. Each ends the question.
export async function answerStillMatters(taskId: string, answer: StillMattersAnswer): Promise<Task> {
  if (realApi) return realPlan.answerStillMatters(taskId, answer)
  const task = findTask(taskId)
  if (!task.stillMatters) throw new Error(`Task ${taskId} isn't asking`)
  if (answer.answer === 'schedule') {
    checkWeek(task, answer.week)
    checkDay(answer.day, answer.week)
    replaceTask(task, placedOnDay(task, answer.day))
  } else if (answer.answer === 'drop') {
    task.state = 'dropped'
  }
  task.stillMatters = false
  return taskOut(task)
}

// What the Add sheet's pickers offer: the aspirations and the goals.
export async function getChoices(): Promise<AddChoices> {
  if (realApi) return real.getChoices()
  return structuredClone({ aspirations: store.aspirations, goals: store.goals.map(listedGoal) })
}

export async function getAspirations(): Promise<AspirationsOverview> {
  if (realApi) return real.getAspirations()
  return structuredClone({
    aspirations: store.aspirations,
    goals: store.goals.map(listedGoal),
    recurringItems: store.recurringItems,
    weekGoals: currentWeekGoals(),
  })
}

export async function getAspiration(aspirationId: string): Promise<AspirationDetail> {
  if (realApi) return real.getAspiration(aspirationId)
  const aspiration = findAspiration(aspirationId)
  const goals = store.goals.filter((goal) => goal.aspirationId === aspirationId)
  return structuredClone({
    aspiration,
    goals: goals.map(listedGoal),
    recurringItems: store.recurringItems.filter((item) => item.aspirationId === aspirationId),
    weekGoals: currentWeekGoals().filter((goal) => goal.aspiration?.id === aspirationId),
    activeCount: activeAspirations().length,
  })
}

// As the API's page: positions and results worked out from the store.
export async function getGoal(goalId: string): Promise<GoalDetail> {
  if (realApi) return realGoals.getGoal(goalId)
  const goal = findGoal(goalId)
  const aspiration = store.aspirations.find((candidate) => candidate.id === goal.aspirationId)
  return structuredClone({
    goal: goalOut(goal),
    aspiration: aspiration ? { id: aspiration.id, name: aspiration.name } : null,
    milestones: milestonesOf(goalId).map(milestoneOut),
    progress: progressOf(goal),
    weekProgress: weekProgressOf(goal),
    sessionsThisWeek: sessionsThisWeekOf(goalId),
    steps: stepsOf(goal).map(taskOut),
    latest: latestResult(goalId),
    quitRecord: quitRecordOf(goal),
  })
}

// A target, from this week. A second change in the same week updates
// that week's row, so earlier weeks keep the target they had.
export async function setWeeklyTarget(goalId: string, target: WeeklyTargetInput): Promise<SavedGoal> {
  if (realApi) return realGoals.setWeeklyTarget(goalId, target)
  const goal = findCurrentGoal(goalId)
  const checked = checkedTarget(goal.type, target)

  const weekOf = thisWeek()
  const row = store.weeklyTargets.find((candidate) => candidate.goalId === goalId && candidate.effectiveFrom === weekOf)
  if (row) Object.assign(row, checked)
  else store.weeklyTargets.push({ goalId, ...checked, effectiveFrom: weekOf })
  return structuredClone(savedGoal(goal))
}

// As the API answers adding a goal or changing its target.
function savedGoal(goal: StoredGoal): SavedGoal {
  return { ...goalOut(goal), sessionsThisWeek: sessionsThisWeekOf(goal.id) }
}

// The API places one session a day (#70), so a target this week has as many as days are left,
// today included, up to the target; a week wrapped up early has its whole week. Null without one,
// or for a goal that isn't active.
function sessionsThisWeekOf(goalId: string): number | null {
  const week = thisWeek()
  const target = findGoal(goalId).status === 'active' ? targetIn(goalId, week) : undefined
  return target ? Math.min(target.sessions, daysLeftIn(week)) : null
}

// From today through Sunday, the week's leftover days included after a mid-week wrap-up.
function daysLeftIn(week: string): number {
  const today = toLocalDay(new Date())
  return weekDays(week, firstDayOf(week)).filter((day) => day >= today).length
}

// As the API names a goal's sessions (API #71): a count's unit in the singular ("lifting
// sessions" is "Lifting session"); an amount's sessions keep the goal's label.
function sessionTitle(target: Pick<WeeklyTarget, 'kind' | 'unit'>, label: string): string {
  if (target.kind !== 'count') return label
  const unit = target.unit
  const single =
    (unit.endsWith('ies') ? `${unit.slice(0, -3)}y`
    : /(sses|ches|shes|xes)$/.test(unit) ? unit.slice(0, -2)
    : unit.endsWith('s') && !unit.endsWith('ss') ? unit.slice(0, -1)
    : unit) || unit
  return single.charAt(0).toUpperCase() + single.slice(1)
}

// A dated one goes in by its date among the upcoming ones, an undated one last (API #73). The
// same id again returns the page as it is.
export async function addMilestone(
  goalId: string,
  milestoneId: string,
  milestone: { measurableLine: string; targetDate?: string },
): Promise<GoalDetail> {
  if (realApi) return realGoals.addMilestone(goalId, milestoneId, milestone)
  const existing = store.milestones.find((candidate) => candidate.id === milestoneId)
  if (existing) {
    if (existing.goalId !== goalId) throw new RefusedError('That id is already in use.')
    return getGoal(goalId)
  }
  const goal = findCurrentGoal(goalId)
  const measurableLine = milestone.measurableLine.trim()
  if (!measurableLine) throw new Error('A milestone needs a measurable line')
  const { targetDate } = milestone
  if (targetDate && !isWithinGoal(targetDate, goal)) throw new Error("A milestone's date must fall between the goal's start and its deadline")

  store.milestones.push({ id: milestoneId, goalId, measurableLine, status: 'upcoming', targetDate: targetDate ?? null })
  if (targetDate) putInOrder(goalId, placedByDate(milestonesOf(goalId), milestoneId))
  return getGoal(goalId)
}

// Hit or not yet, kept as a check-in dated today with the result. A building
// or quitting goal's milestones are checked in in order, so only Next can be,
// and the goal's own line (no milestone) once every milestone is hit: a hit
// there reaches the goal.
export async function checkIn(
  goalId: string,
  milestoneId: string | null,
  outcome: 'hit' | 'notYet',
  result?: string,
): Promise<GoalDetail> {
  if (realApi) return realGoals.checkIn(goalId, milestoneId, outcome, result)
  const goal = findCurrentGoal(goalId)
  const next = nextMilestone(milestonesOf(goalId))
  const milestone = milestoneId === null ? undefined : findMilestone(milestoneId)
  if (milestone && milestone.goalId !== goalId) throw new Error(`${milestoneId} isn't one of ${goalId}'s`)
  if (milestone?.status === 'hit') throw new Error(`${milestoneId} is already hit`)
  if (milestone && milestone !== next) throw new Error(`${milestoneId} isn't next`)
  if (!milestone && next) throw new Error(`${goalId} has milestones still to hit`)

  const today = toLocalDay(new Date())
  if (milestone) milestone.status = outcome
  else if (outcome === 'hit') Object.assign(goal, { status: 'reached', endedOn: today })
  store.checkIns.push({ id: newDeviceId(), goalId, milestoneId, outcome, result: result?.trim() || null, checkedInOn: today })
  return getGoal(goalId)
}

// A plain edit (API #73): the line and date, sent whole. The status stays and no other
// milestone moves; an upcoming one whose date changed goes in by its date.
export async function updateMilestone(milestoneId: string, edit: MilestoneEdit): Promise<GoalDetail> {
  if (realApi) return realGoals.updateMilestone(milestoneId, edit)
  const { milestone, goal, measurableLine, targetDate } = checkedEdit(milestoneId, edit)
  const resorts = milestone.status === 'upcoming' && targetDate !== null && targetDate !== milestone.targetDate
  milestone.targetDate = targetDate
  milestone.measurableLine = measurableLine
  if (resorts) putInOrder(goal.id, placedByDate(milestonesOf(goal.id), milestoneId))
  return getGoal(goal.id)
}

// Move the date and Adjust the milestone, after a not yet: the line and date, sent whole. It
// goes back to upcoming and stays where it is; a later date pushes the ones after it out. Its
// check-ins stay. A hit one is refused.
export async function adjustMilestone(milestoneId: string, edit: MilestoneEdit): Promise<GoalDetail> {
  if (realApi) return realGoals.adjustMilestone(milestoneId, edit)
  const { milestone, goal, measurableLine, targetDate } = checkedEdit(milestoneId, edit)
  if (milestone.status === 'hit') throw new RefusedError("A milestone that's hit has nothing to adjust.")

  if (targetDate) {
    const moved = pushedDates(goal, milestonesOf(goal.id), milestoneId, targetDate)
    for (const row of moved) findMilestone(row.id).targetDate = row.targetDate
  }
  milestone.targetDate = targetDate
  milestone.measurableLine = measurableLine
  milestone.status = 'upcoming'
  return getGoal(goal.id)
}

// Every milestone of the goal, in the new order. Only undated upcoming ones may move, among
// the upcoming ones (API #73).
export async function reorderMilestones(goalId: string, ids: string[]): Promise<GoalDetail> {
  if (realApi) return realGoals.reorderMilestones(goalId, ids)
  findGoal(goalId)
  const milestones = milestonesOf(goalId)
  const listed = new Set(ids)
  if (ids.length !== milestones.length || listed.size !== ids.length || milestones.some((milestone) => !listed.has(milestone.id))) {
    throw new RefusedError('The order must list every milestone of the goal once.')
  }
  if (!reorderAllowed(milestones, ids)) throw new RefusedError('Only a milestone with no date can be moved.')
  putInOrder(goalId, ids)
  return getGoal(goalId)
}

function checkedEdit(milestoneId: string, edit: MilestoneEdit) {
  const milestone = findMilestone(milestoneId)
  const goal = findCurrentGoal(milestone.goalId)
  const measurableLine = edit.measurableLine.trim()
  if (!measurableLine) throw new Error('A milestone needs a measurable line')
  const targetDate = edit.targetDate ?? null
  if (targetDate && !isWithinGoal(targetDate, goal)) {
    throw new Error("A milestone's date must fall between the goal's start and its deadline")
  }
  return { milestone, goal, measurableLine, targetDate }
}

// The goal's milestones in the order given; a goal's order is its rows' order in the store.
function putInOrder(goalId: string, ids: string[]) {
  const others = store.milestones.filter((milestone) => milestone.goalId !== goalId)
  store.milestones = [...others, ...ids.map(findMilestone)]
}

// Keep the date: a not-yet milestone back to upcoming. An upcoming one stays
// as it is; a hit one can't be kept.
export async function keepMilestone(milestoneId: string): Promise<GoalDetail> {
  if (realApi) return realGoals.keepMilestone(milestoneId)
  const milestone = findMilestone(milestoneId)
  findCurrentGoal(milestone.goalId)
  if (milestone.status === 'hit') throw new Error(`${milestoneId} is already hit`)
  milestone.status = 'upcoming'
  return getGoal(milestone.goalId)
}

// Its not-done tasks this week are set aside, keeping their day,
// as when an aspiration is retired with "Pause them".
export async function pauseGoal(goalId: string): Promise<Goal> {
  if (realApi) return realGoals.pauseGoal(goalId)
  const goal = findGoal(goalId)
  if (goal.status !== 'active') throw new Error(`${goalId} is ${goal.status}`)
  pauseWork([goal], [])
  return structuredClone(goalOut(goal))
}

// Active again, from paused: its set-aside tasks this week come back. The
// API places sessions on later days, as a new goal's; the stand-in, which
// places none, leaves them in the bank. Allowed under a retired aspiration: the goal keeps it.
export async function resumeGoal(goalId: string): Promise<Goal> {
  if (realApi) return realGoals.resumeGoal(goalId)
  return changeStatus(goalId, ['paused'], 'active', (goal) => {
    const weekOf = thisWeek()
    for (const task of store.tasks) {
      if (task.goalId === goalId && task.week === weekOf && task.setAside) {
        task.setAside = false
        replaceTask(task, inTheBank(task))
      }
    }
    goal.status = 'active' // a paused goal has no end date to clear
  })
}

// Active again after reaching it by mistake; the end date goes.
export async function reopenGoal(goalId: string): Promise<Goal> {
  if (realApi) return realGoals.reopenGoal(goalId)
  return changeStatus(goalId, ['reached'], 'active', comeBack)
}

// The same goal, active again after ending it; the end date goes.
export async function goAgain(goalId: string): Promise<Goal> {
  if (realApi) return realGoals.goAgain(goalId)
  return changeStatus(goalId, ['ended'], 'active', comeBack)
}

// The goal whole, as typed, with its deadline: a slipped one pushed back no longer slips. A
// deadline can't come before the start or a milestone's date, and a goal can't move under a
// retired aspiration, as the API says.
export async function updateGoal(goalId: string, edit: GoalEdit): Promise<Goal> {
  if (realApi) return realGoals.updateGoal(goalId, edit)
  const goal = findGoal(goalId)
  const { deadline } = edit
  if (edit.aspirationId && edit.aspirationId !== goal.aspirationId) {
    const aspiration = store.aspirations.find((row) => row.id === edit.aspirationId)
    if (aspiration?.status === 'retired') throw new RefusedError("A goal can't be put under a retired aspiration.")
  }
  if (deadline !== null && deadline !== undefined) {
    if (deadline < goal.startDate) throw new RefusedError("A deadline can't be before the start date.")
    const milestones = store.milestones.filter((milestone) => milestone.goalId === goalId)
    if (milestones.some((milestone) => milestone.targetDate !== null && milestone.targetDate > deadline)) {
      throw new RefusedError("A deadline can't be before a milestone's date.")
    }
  }
  renameSessions(goalId, goal.label, edit.label)
  Object.assign(goal, {
    label: edit.label,
    measurableLine: edit.measurableLine,
    baseline: edit.baseline ?? null,
    aspirationId: edit.aspirationId ?? null,
    deadline: deadline ?? null,
  })
  return goalOut(goal)
}

// As the API does: a goal's open sessions from this week on, still named as its target names
// them, take the new label's name. A count's sessions are named for their unit, so keep theirs.
function renameSessions(goalId: string, oldLabel: string, newLabel: string) {
  for (const task of store.tasks) {
    if (task.goalId !== goalId || task.origin !== 'weeklyTarget' || task.state !== 'open') continue
    if (task.week === null || task.week < thisWeek()) continue
    const target = targetIn(goalId, task.week)
    if (target && task.title === sessionTitle(target, oldLabel)) task.title = sessionTitle(target, newLabel)
  }
}

// Ended for now, today. Its tasks stay as they are.
export async function endGoal(goalId: string): Promise<Goal> {
  if (realApi) return realGoals.endGoal(goalId)
  return changeStatus(goalId, ['active', 'paused'], 'ended', (goal) => finish(goal, 'ended'))
}

// Reached today, as a hit on the goal's own line does. Its tasks stay as they are.
export async function markGoalReached(goalId: string): Promise<Goal> {
  if (realApi) return realGoals.markGoalReached(goalId)
  return changeStatus(goalId, ['active', 'paused'], 'reached', (goal) => finish(goal, 'reached'))
}

// A quitting goal's day, held or not, and its urge, for any day from its start to today (or
// the day it ended). Queued writes (api/queue.ts); each returns the whole day.
export async function answerQuitDay(goalId: string, day: string, held: boolean): Promise<QuitDay> {
  if (realApi) return realGoals.answerQuitDay(goalId, day, held)
  return changeQuitDay(goalId, day, { held })
}

export async function clearQuitDay(goalId: string, day: string): Promise<QuitDay> {
  if (realApi) return realGoals.clearQuitDay(goalId, day)
  return changeQuitDay(goalId, day, { held: null })
}

export async function rateUrge(goalId: string, day: string, level: UrgeLevel): Promise<QuitDay> {
  if (realApi) return realGoals.rateUrge(goalId, day, level)
  return changeQuitDay(goalId, day, { urge: level })
}

export async function clearUrgeRating(goalId: string, day: string): Promise<QuitDay> {
  if (realApi) return realGoals.clearUrgeRating(goalId, day)
  return changeQuitDay(goalId, day, { urge: null })
}

function changeQuitDay(goalId: string, day: string, change: Partial<Pick<QuitDay, 'held' | 'urge'>>): QuitDay {
  const goal = findGoal(goalId)
  if (goal.type !== 'quitting') throw new RefusedError('Only a quitting goal has a daily record.')
  if (day < goal.startDate) throw new RefusedError('That day is before the goal started.')
  if (day > toLocalDay(new Date())) throw new RefusedError("That day hasn't come yet.")
  if (day > lastQuitDay(goal)) throw new RefusedError('That day is after the goal ended.')

  const changed = { ...quitDayOf(goalId, day), ...change }
  store.quitDays = [
    ...store.quitDays.filter((row) => !(row.goalId === goalId && row.day === day)),
    ...(changed.held === null && changed.urge === null ? [] : [changed]),
  ]
  return structuredClone(changed)
}

function quitDayOf(goalId: string, day: string): QuitDay {
  return store.quitDays.find((row) => row.goalId === goalId && row.day === day) ?? { goalId, day, held: null, urge: null }
}

// Today, or the day the goal ended or was reached.
function lastQuitDay(goal: StoredGoal): string {
  const today = toLocalDay(new Date())
  return goal.endedOn !== null && goal.endedOn < today ? goal.endedOn : today
}

const RECENT_QUIT_DAYS = 28

// As the API works it out: the last 28 days, newest first; the held answers since the last
// no (or the start); and the days before the last one in that run with no answer.
function quitRecordOf(goal: StoredGoal): QuitRecord | null {
  if (goal.type !== 'quitting') return null
  const through = lastQuitDay(goal)
  const answers = store.quitDays.filter((row) => row.goalId === goal.id && row.held !== null && row.day <= through)
  const lastNo = answers.filter((row) => row.held === false).map((row) => row.day).sort().at(-1)
  const first = lastNo ? dayAfter(lastNo) : goal.startDate
  const runDays = daysFrom(first, through).slice(0, -1)
  const answered = new Set(answers.map((row) => row.day))
  const shownFrom = [goal.startDate, dayBefore(through, RECENT_QUIT_DAYS - 1)].sort().at(-1)!
  return {
    days: daysFrom(shownFrom, through).reverse().map((day) => quitDayOf(goal.id, day)),
    heldRun: answers.filter((row) => row.held && row.day >= first).length,
    unknownInRun: runDays.filter((day) => !answered.has(day)).length,
  }
}

// Each active quitting goal started by the week's end, with its days that week from its start.
function weekQuitGoals(week: string): WeekQuitGoal[] {
  const days = daysFrom(firstDayOf(week), dayBefore(weekAfter(week), 1))
  return store.goals
    .filter((goal) => goal.type === 'quitting' && goal.status === 'active' && goal.startDate <= days[days.length - 1])
    .map((goal) => ({
      id: goal.id,
      label: goal.label,
      days: days.filter((day) => day >= goal.startDate).map((day) => quitDayOf(goal.id, day)),
    }))
}

// Every day from `first` to `last`, both kept; none when `last` is before `first`.
function daysFrom(first: string, last: string): string[] {
  const days: string[] = []
  for (let day = first; day <= last; day = dayAfter(day)) days.push(day)
  return days
}

function dayAfter(day: string): string {
  return toLocalDay(addDays(fromLocalDay(day), 1))
}

function dayBefore(day: string, count: number): string {
  return toLocalDay(addDays(fromLocalDay(day), -count))
}

// A blank why is null; anything not given stays as it was.
export async function updateAspiration(
  aspirationId: string,
  changes: { name?: string; why?: string },
): Promise<Aspiration> {
  if (realApi) return real.updateAspiration(aspirationId, changes)
  const aspiration = findAspiration(aspirationId)
  const name = changes.name?.trim()
  if (name === '') throw new Error('An aspiration needs a name')

  if (name !== undefined) aspiration.name = name
  if (changes.why !== undefined) {
    aspiration.why = changes.why.trim() || null
  }
  return structuredClone(aspiration)
}

// Swaps priority with the active aspiration just above or below.
export async function moveAspiration(aspirationId: string, direction: 'up' | 'down'): Promise<Aspiration[]> {
  if (realApi) return real.moveAspiration(aspirationId, direction)
  const aspiration = findActiveAspiration(aspirationId)
  const order = activeAspirations()
  const index = order.indexOf(aspiration)
  const neighbour = order[direction === 'up' ? index - 1 : index + 1]
  if (!neighbour) throw new Error(`${aspirationId} is already ${direction === 'up' ? 'first' : 'last'}`)

  const position = aspiration.position
  aspiration.position = neighbour.position
  neighbour.position = position
  return structuredClone(activeAspirations())
}

// 'pause': its active goals pause, its recurring items turn off, and their
// not-done tasks this week are set aside, keeping their day.
// 'keep': its active and paused goals and its recurring items carry on with
// no aspiration. Either way its reached and ended goals stay with it.
export async function retireAspiration(aspirationId: string, itsWork: 'pause' | 'keep'): Promise<Aspiration> {
  if (realApi) return real.retireAspiration(aspirationId, itsWork)
  const aspiration = findActiveAspiration(aspirationId)
  const goals = store.goals.filter((goal) => goal.aspirationId === aspirationId && isCurrentGoal(goal))
  const items = store.recurringItems.filter((item) => item.aspirationId === aspirationId)

  if (itsWork === 'pause') pauseWork(goals, items)
  else {
    for (const goal of goals) goal.aspirationId = null
    for (const item of items) item.aspirationId = null
  }

  aspiration.status = 'retired'
  aspiration.retiredOn = toLocalDay(new Date())
  aspiration.position = null
  activeAspirations().forEach((active, index) => (active.position = index + 1))
  return structuredClone(aspiration)
}

// Active again, last in priority. Goals and recurring items it paused stay paused.
export async function bringBackAspiration(aspirationId: string): Promise<Aspiration> {
  if (realApi) return real.bringBackAspiration(aspirationId)
  const aspiration = findAspiration(aspirationId)
  if (aspiration.status !== 'retired') throw new Error(`${aspirationId} is not retired`)

  aspiration.position = activeAspirations().length + 1
  aspiration.status = 'active'
  aspiration.retiredOn = null
  return structuredClone(aspiration)
}

export async function getUpkeep(): Promise<Upkeep> {
  if (realApi) return realPlan.getUpkeep()
  const weekOf = thisWeek()
  return structuredClone({
    recurringItems: store.recurringItems.filter((item) => item.aspirationId === null),
    tasks: shown(store.tasks.filter((task) => isLoose(task) && isWaiting(task) && (task.week ?? '') >= weekOf)),
  })
}

export async function getSettings(): Promise<Settings> {
  if (realApi) return realSettings.getSettings()
  return structuredClone(store.settings)
}

// Set today, even when it's the intensity already set: the person chose it again.
export async function setIntensity(intensity: Intensity): Promise<Settings> {
  if (realApi) return realSettings.setIntensity(intensity)
  if (!isIntensity(intensity)) throw new Error(`Unknown intensity ${intensity}`)
  store.settings.intensity = intensity
  return structuredClone(store.settings)
}

// Saved as the API does: a moment already past this week opens next week on the next read.
export async function setPlanNextWeek(planNextWeek: PlanNextWeek): Promise<Settings> {
  if (realApi) return realSettings.setPlanNextWeek(planNextWeek)
  if (!Object.hasOwn(PLAN_NEXT_WEEK_AT, planNextWeek) && planNextWeek !== 'whenWeekStarts') {
    throw new Error(`Unknown choice ${planNextWeek}`)
  }
  store.settings.planNextWeek = planNextWeek
  return structuredClone(store.settings)
}

// In the bank of this week, or of its due week when that's later. With a day that's still
// allowed (today or later, in an open week) it goes on that day, placed by hand, whatever its
// due date; a day no longer allowed saves it in this week's bank, as the API does.
export async function addTask(task: NewTask, taskId = newDeviceId()): Promise<Task> {
  if (realApi) return realPlan.addTask(task, taskId)
  const existing = store.tasks.find((candidate) => candidate.id === taskId)
  if (existing) return taskOut(existing)
  const title = task.title.trim()
  if (!title) throw new Error('A task needs a title')
  const goal = task.goalId ? findActiveGoal(task.goalId) : undefined

  const today = toLocalDay(new Date())
  // A one-off goal's step with no day and no due date waits on the goal, in no week (API #72).
  const waits = goal?.type === 'oneOff' && !task.dueDate
  const added = newStoredTask({
    id: taskId,
    title,
    origin: 'byHand',
    week: waits ? null : taskWeek(task.dueDate),
    goalId: task.goalId ?? null,
    dueDate: task.dueDate ?? null,
    timeOfDay: task.timeOfDay ? { ...task.timeOfDay } : null,
  })
  // A day from today on is pinned there by hand, in its week (a leftover day's is the current
  // one), open or not.
  if (task.day && task.day >= today) {
    replaceTask(added, placedOnDay({ ...added, week: weekForDay(task.day, thisWeek()) }, task.day))
  }
  store.tasks.push(added)
  return taskOut(added)
}

// This week's Monday, or the Monday of the due date's week when that's later. The server
// decides this (ADR-008); the mock only imitates it.
function taskWeek(dueDate: string | null | undefined): string {
  const current = thisWeek()
  if (!dueDate) return current
  const dueWeek = toLocalDay(mondayOf(fromLocalDay(dueDate)))
  return dueWeek > current ? dueWeek : current
}

// Its id is made here, on the device. Everything is checked before anything
// is stored. A weekly target's tasks stand in for the planner, so the new
// goal can be followed into the week.
export async function createGoal(goal: NewGoal): Promise<SavedGoal> {
  if (realApi) return realGoals.createGoal(goal)
  const label = goal.label.trim()
  const measurableLine = goal.measurableLine.trim()
  if (!label || !measurableLine) throw new Error('A goal needs a label and a measurable line')
  if (goal.aspirationId) findActiveAspiration(goal.aspirationId)
  const startDate = goal.startDate ?? toLocalDay(new Date())
  if (goal.deadline && !isWithinGoal(goal.deadline, { startDate })) throw new Error("A goal's deadline can't come before its start")
  const target = goal.weeklyTarget && checkedTarget(goal.type, goal.weeklyTarget)

  const added: StoredGoal = {
    id: newDeviceId(),
    label,
    measurableLine,
    type: goal.type,
    status: 'active',
    startDate,
    aspirationId: goal.aspirationId ?? null,
    baseline: goal.baseline?.trim() || null,
    deadline: goal.deadline ?? null,
    endedOn: null,
    createdAt: new Date().toISOString(),
  }
  store.goals.push(added)
  if (target) {
    const weekOf = thisWeek()
    store.weeklyTargets.push({ goalId: added.id, ...target, effectiveFrom: weekOf })
    for (let count = 0; count < Math.min(target.sessions, daysLeftIn(weekOf)); count++) {
      store.tasks.push(newStoredTask({ title: sessionTitle(target, label), origin: 'weeklyTarget', week: weekOf, goalId: added.id }))
    }
  }
  return structuredClone(savedGoal(added))
}

// Last in priority; it can be moved up on its page. Its id is made here, on
// the device, as the real API expects.
export async function addAspiration(aspiration: NewAspiration): Promise<Aspiration> {
  if (realApi) return real.addAspiration(aspiration)
  const name = aspiration.name.trim()
  if (!name) throw new Error('An aspiration needs a name')

  const added: Aspiration = {
    id: newDeviceId(),
    name,
    why: aspiration.why?.trim() || null,
    position: activeAspirations().length + 1,
    status: 'active',
    createdAt: new Date().toISOString(),
    retiredOn: null,
  }
  store.aspirations.push(added)
  return structuredClone(added)
}

// Active from now. Without an aspiration it belongs to Keep life running.
// Its tasks are the planner's, so none are added here.
export async function addRecurringItem(item: NewRecurringItem): Promise<RecurringItem> {
  if (realApi) return realPlan.createRecurringItem(item)
  const name = item.name.trim()
  if (!name) throw new Error('A recurring item needs a name')
  if (item.aspirationId) findActiveAspiration(item.aspirationId)

  const added: RecurringItem = {
    id: newDeviceId(),
    name,
    aspirationId: item.aspirationId ?? null,
    fromGoalId: item.fromGoalId ?? null,
    schedule: item.schedule,
    startsOn: item.startsOn,
    active: true,
    createdAt: new Date().toISOString(),
  }
  store.recurringItems.push(added)
  return structuredClone(added)
}

// The item changes and its open tasks take the new name. Where they sit is left as it is:
// the API moves them to follow a new repeat (API #49), and nothing here needs that imitated.
export async function updateRecurringItem(itemId: string, edit: RecurringItemEdit): Promise<RecurringItem> {
  if (realApi) return realPlan.updateRecurringItem(itemId, edit)
  const item = findRecurringItem(itemId)
  const name = edit.name.trim()
  if (!name) throw new Error('A recurring item needs a name')
  if (edit.aspirationId) findActiveAspiration(edit.aspirationId)

  Object.assign(item, { name, aspirationId: edit.aspirationId ?? null, schedule: edit.schedule, startsOn: edit.startsOn })
  for (const task of store.tasks) {
    if (task.recurringItemId === itemId && task.state === 'open') task.title = name
  }
  return structuredClone(item)
}

// Off: its waiting tasks this week are set aside, keeping their day, as when a goal pauses.
export async function turnOffRecurringItem(itemId: string): Promise<RecurringItem> {
  if (realApi) return realPlan.turnOffRecurringItem(itemId)
  const item = findRecurringItem(itemId)
  pauseWork([], [item])
  return structuredClone(item)
}

// On again: its set-aside tasks this week come back. The API places them on
// later days, as a new item's; the stand-in leaves them in the bank.
export async function turnOnRecurringItem(itemId: string): Promise<RecurringItem> {
  if (realApi) return realPlan.turnOnRecurringItem(itemId)
  const item = findRecurringItem(itemId)
  const weekOf = thisWeek()
  for (const task of store.tasks) {
    if (task.recurringItemId === itemId && task.week === weekOf && task.setAside) {
      task.setAside = false
      replaceTask(task, inTheBank(task))
    }
  }
  item.active = true
  return structuredClone(item)
}

function findRecurringItem(itemId: string): RecurringItem {
  const item = store.recurringItems.find((candidate) => candidate.id === itemId)
  if (!item) throw new NotFoundError(`No recurring item with id ${itemId}`)
  return item
}

// Back to the bank, in the week the change was made in; the day is cleared and the rollover
// count stays. Refused once the task has left that week, as the API does (a 409).
// A waiting task added by hand, such as a one-off goal's step, goes in this week's bank (API #72).
export async function moveTaskToBank(taskId: string, week: string): Promise<Task> {
  if (realApi) return realPlan.moveTaskToBank(taskId, week)
  const waiting = findTask(taskId)
  if (waiting.week === null && waiting.state === 'open' && waiting.origin === 'byHand') return bankWaiting(waiting)
  const task = findPlannedTask(taskId)
  checkWeek(task, week)
  replaceTask(task, inTheBank(task))
  return taskOut(task)
}

// Onto a day, placed by hand: from the bank, or from another day. Within its week for any task
// (a fixed-day one too); a task added by hand can go to a day in another week. A move sent again
// is a repeat, as the API takes it.
export async function placeTask(taskId: string, week: string, day: string): Promise<Task> {
  if (realApi) return realPlan.placeTask(taskId, week, day)
  const task = findWaitingTask(taskId)
  if (task.plannedDay === day && task.placedByHand) return taskOut(task)
  if (task.week === null) return placeWaiting(task, day)
  checkWeek(task, week)
  const dayWeek = weekForDay(day, thisWeek())
  if (dayWeek === week) {
    checkDay(day, week)
  } else {
    if (task.origin !== 'byHand') throw new RefusedError('A goal session or a recurring task stays in its own week.')
    if (day < toLocalDay(new Date())) throw new RefusedError("Can't place a task on a past day")
    task.week = dayWeek
  }
  replaceTask(task, placedOnDay(task, day))
  return taskOut(task)
}

// "I decided not to do this": it stays in history, and leaves its day.
export async function dropTask(taskId: string): Promise<Task> {
  if (realApi) return realPlan.dropTask(taskId)
  const task = findWaitingTask(taskId)
  task.state = 'dropped'
  return taskOut(task)
}

// Both tasks are checked before either changes, so a bad ID changes nothing.
// The bank task goes onto the given day, and the other goes to the bank. From this week's bank
// into next week (open), only a task added by hand moves, as the API has it (API #72).
export async function swapTasks(taskId: string, swap: Swap): Promise<{ toBank: Task; placed: Task }> {
  if (realApi) return realPlan.swapTasks(taskId, swap)
  const { week, bankTaskId, day } = swap
  const bankWeek = swap.bankWeek ?? week
  const toBank = findPlannedTask(taskId)
  const placed = findBankTask(bankTaskId)
  checkWeek(toBank, week)
  checkWeek(placed, bankWeek)
  checkDay(day, week)
  if (bankWeek !== week) {
    if (week !== weekAfter(thisWeek()) || !nextWeekOpen()) throw new RefusedError("That week hasn't opened.")
    if (placed.origin !== 'byHand') throw new RefusedError('A goal session or a recurring task stays in its own week.')
    placed.week = week
  }
  replaceTask(toBank, inTheBank(toBank))
  replaceTask(placed, placedOnDay(placed, day))
  return { toBank: taskOut(toBank), placed: taskOut(placed) }
}

// What was typed, sent whole. Refused once the task is done, dropped or lapsed (API #72).
export async function updateTask(taskId: string, edit: TaskEdit): Promise<Task> {
  if (realApi) return realPlan.updateTask(taskId, edit)
  const task = findTask(taskId)
  if (task.state !== 'open') throw new RefusedError(`A ${task.state} task can't be edited.`)
  replaceTask(task, { ...task, title: edit.title, dueDate: edit.dueDate ?? null, timeOfDay: edit.timeOfDay ?? null })
  return taskOut(task)
}

function bankWaiting(task: StoredTask): Task {
  const goal = store.goals.find((candidate) => candidate.id === task.goalId)
  replaceTask(task, inTheBank({ ...task, week: thisWeek() }))
  task.setAside = goal !== undefined && goal.status !== 'active'
  return taskOut(task)
}

// A one-off goal's step leaves its week, from a day or the bank, and waits on the goal again.
// Refused for any other task and once done; sent again, nothing changes (API #72).
export async function sendTaskLater(taskId: string): Promise<Task> {
  if (realApi) return realPlan.sendTaskLater(taskId)
  const task = findTask(taskId)
  const goal = store.goals.find((candidate) => candidate.id === task.goalId)
  if (task.origin !== 'byHand' || goal?.type !== 'oneOff') throw new RefusedError('Only a step can wait on its goal.')
  if (task.state !== 'open') throw new RefusedError(`A ${task.state} step can't wait.`)
  if (task.week !== null && task.week < thisWeek()) throw new RefusedError('That week has closed.')
  replaceTask(task, { ...task, week: null, plannedDay: null, placedByHand: false })
  task.setAside = false
  return taskOut(task)
}

// Every step the goal's page lists, in the new order; a list that doesn't match is refused.
export async function reorderSteps(goalId: string, ids: string[]): Promise<GoalDetail> {
  if (realApi) return realGoals.reorderSteps(goalId, ids)
  const goal = findGoal(goalId)
  if (goal.type !== 'oneOff') throw new RefusedError('Only a one-off goal has steps.')
  const steps = stepsOf(goal)
  const listed = new Set(ids)
  if (ids.length !== steps.length || listed.size !== ids.length || steps.some((step) => !listed.has(step.id))) {
    throw new RefusedError("That isn't the goal's steps.")
  }
  const slots = steps.map((step) => store.tasks.indexOf(step))
  ids.forEach((id, index) => (store.tasks[slots[index]] = steps.find((step) => step.id === id)!))
  return getGoal(goalId)
}

// A waiting task (no row yet, such as a one-off goal's undated step) gets its row on the day, in
// that day's week; under a goal that isn't active it's set aside (API #60).
function placeWaiting(task: StoredTask, day: string): Task {
  if (task.origin !== 'byHand') throw new RefusedError(`Task ${task.id} is not in play`)
  if (day < toLocalDay(new Date())) throw new RefusedError('A task goes on a day from today on.')
  const dayWeek = weekForDay(day, thisWeek())
  const goal = store.goals.find((candidate) => candidate.id === task.goalId)
  replaceTask(task, placedOnDay({ ...task, week: dayWeek }, day))
  task.setAside = goal !== undefined && goal.status !== 'active'
  return taskOut(task)
}

function checkWeek(task: Task, week: string) {
  if (task.week !== week) throw new RefusedError(`Task ${task.id} has moved on to another week`)
}

function checkDay(day: string, week: string) {
  if (day < toLocalDay(new Date())) throw new RefusedError("Can't place a task on a past day")
  if (weekForDay(day, thisWeek()) !== week) throw new RefusedError('A task goes on a day in its own week')
}

// Monday, or, while the week is current, the day the week before was wrapped up when that was
// before its Sunday ended. Once closed it reads Monday to Sunday, as the API's does.
function firstDayOf(week: string): string {
  return week === thisWeek() ? (store.leftoverFrom[week] ?? week) : week
}

// The deletes (spec 038), as api/specs/delete.md's table: what goes with each is removed from
// the store, so a second delete is a 404, which the screens count as done.
export async function deleteTask(taskId: string): Promise<void> {
  if (realApi) return realPlan.deleteTask(taskId)
  const task = findTask(taskId)
  store.tasks = store.tasks.filter((candidate) => candidate !== task)
}

// Its check-ins go; the goal's other milestones move up (positions are worked out from the order).
export async function deleteMilestone(milestoneId: string): Promise<GoalDetail> {
  if (realApi) return realGoals.deleteMilestone(milestoneId)
  const milestone = findMilestone(milestoneId)
  store.milestones = store.milestones.filter((candidate) => candidate !== milestone)
  store.checkIns = store.checkIns.filter((checkIn) => checkIn.milestoneId !== milestoneId)
  return getGoal(milestone.goalId)
}

// Everything of the goal's goes; a recurring item continued from it stays, from no goal.
export async function deleteGoal(goalId: string): Promise<void> {
  if (realApi) return realGoals.deleteGoal(goalId)
  const goal = findGoal(goalId)
  store.goals = store.goals.filter((candidate) => candidate !== goal)
  store.tasks = store.tasks.filter((task) => task.goalId !== goalId)
  store.milestones = store.milestones.filter((milestone) => milestone.goalId !== goalId)
  store.checkIns = store.checkIns.filter((checkIn) => checkIn.goalId !== goalId)
  store.weeklyTargets = store.weeklyTargets.filter((target) => target.goalId !== goalId)
  store.quitDays = store.quitDays.filter((quitDay) => quitDay.goalId !== goalId)
  for (const item of store.recurringItems) if (item.fromGoalId === goalId) item.fromGoalId = null
}

// Its goals and recurring items stay, with no aspiration; the other active ones move up.
export async function deleteAspiration(aspirationId: string): Promise<void> {
  if (realApi) return real.deleteAspiration(aspirationId)
  const aspiration = findAspiration(aspirationId)
  store.aspirations = store.aspirations.filter((candidate) => candidate !== aspiration)
  for (const goal of store.goals) if (goal.aspirationId === aspirationId) goal.aspirationId = null
  for (const item of store.recurringItems) if (item.aspirationId === aspirationId) item.aspirationId = null
  activeAspirations().forEach((active, index) => (active.position = index + 1))
}

// Its open tasks go; its done, dropped and lapsed ones stay in history, no longer linked to it.
export async function deleteRecurringItem(itemId: string): Promise<void> {
  if (realApi) return realPlan.deleteRecurringItem(itemId)
  const item = findRecurringItem(itemId)
  store.recurringItems = store.recurringItems.filter((candidate) => candidate !== item)
  store.tasks = store.tasks.filter((task) => !(task.recurringItemId === itemId && task.state === 'open'))
  for (const task of store.tasks) if (task.recurringItemId === itemId) task.recurringItemId = null
}

// The mock keeps one object per task, so a change made on a copy is put back on it.
function replaceTask(stored: StoredTask, next: Task) {
  Object.assign(stored, next)
}

// A task as the API sends it: without what only the mock keeps, and with its goal's label and
// aspiration, what closing would do, and whether it stays on its day.
function taskOut({ setAside: _setAside, rolledFrom: _rolledFrom, ...task }: StoredTask): Task {
  return structuredClone({
    ...task,
    goalLabel: store.goals.find((goal) => goal.id === task.goalId)?.label ?? null,
    atClose: atCloseOf(task),
    aspiration: aspirationOf(task),
    fixedDay: isFixedDayTask(task),
    fixedSchedule: fixedScheduleOf(task),
  })
}

// Its goal's aspiration, or for a recurring item's task with no goal, the item's.
function aspirationOf(task: Pick<Task, 'goalId'> & Partial<Pick<Task, 'recurringItemId'>>): Task['aspiration'] {
  const goal = store.goals.find((candidate) => candidate.id === task.goalId)
  const item = goal ? undefined : store.recurringItems.find((candidate) => candidate.id === task.recurringItemId)
  const aspirationId = goal ? goal.aspirationId : item?.aspirationId
  const aspiration = store.aspirations.find((candidate) => candidate.id === aspirationId)
  return aspiration ? { id: aspiration.id, name: aspiration.name, position: aspiration.position } : null
}

function isFixedDayTask(task: Pick<Task, 'recurringItemId' | 'carriedOver'>): boolean {
  return fixedScheduleOf(task) !== null
}

// A fixed-day task carries its item's days, so the task sheet can name them (API #93). One
// that carried over is placed like any task, so it has none.
function fixedScheduleOf(task: Pick<Task, 'recurringItemId' | 'carriedOver'>): Task['fixedSchedule'] {
  const item = store.recurringItems.find((candidate) => candidate.id === task.recurringItemId)
  if (item === undefined || item.schedule.kind === 'flexible' || task.carriedOver > 0) return null
  return item.schedule
}

// What closing its week does to a task that's still open: by-hand and fixed-day tasks carry
// over; a goal's session or a flexible item's task ends with the week. The server decides this
// (ADR-008); the mock only imitates it.
function atCloseOf(task: Task & { setAside?: boolean }): Task['atClose'] {
  if (task.state !== 'open' || task.setAside || task.week === null) return null
  if (task.origin === 'byHand') return 'carriesOver'
  if (task.origin === 'weeklyTarget') return 'ends'
  const item = store.recurringItems.find((candidate) => candidate.id === task.recurringItemId)
  return item?.schedule.kind === 'flexible' ? 'ends' : 'carriesOver'
}

// What the API would send: set-aside, dropped and lapsed tasks aren't shown.
function shown(tasks: StoredTask[]): Task[] {
  return tasks
    .filter((task) => !task.setAside && (task.state === 'open' || task.state === 'done'))
    .map(taskOut)
}

function newStoredTask(fields: Pick<StoredTask, 'title' | 'origin'> & Partial<StoredTask>): StoredTask {
  return {
    id: newDeviceId(),
    state: 'open',
    goalId: null,
    goalLabel: null,
    aspiration: null,
    recurringItemId: null,
    fixedDay: false,
    dueDate: null,
    timeOfDay: null,
    valueLogged: null,
    completedAt: null,
    completedOn: null,
    week: null,
    plannedDay: null,
    placedByHand: false,
    carriedOver: 0,
    atClose: null,
    stillMatters: false,
    weekOutcome: null,
    setAside: false,
    ...fields,
  }
}

function findPlannedTask(taskId: string): StoredTask {
  const task = findTask(taskId)
  if (!isPlanned(task) || task.setAside) throw new RefusedError(`Task ${taskId} is not planned`)
  return task
}

function findWaitingTask(taskId: string): StoredTask {
  const task = findTask(taskId)
  if (!isWaiting(task)) throw new RefusedError(`Task ${taskId} is not in play`)
  return task
}

function findBankTask(taskId: string): StoredTask {
  const task = findTask(taskId)
  if (!isInBank(task) || task.setAside) throw new RefusedError(`Task ${taskId} is not in the bank`)
  return task
}

function isLoose(task: Task): boolean {
  return task.goalId === null && task.recurringItemId === null
}

// On a day or in the bank: not done, and not set aside.
function isWaiting(task: StoredTask): boolean {
  return task.state === 'open' && !task.setAside
}

// The later of the phone's week and the week after the last one wrapped up.
function thisWeek(): string {
  const phones = toLocalDay(mondayOf(new Date()))
  return store.closedThrough !== null && weekAfter(store.closedThrough) > phones ? weekAfter(store.closedThrough) : phones
}

// When each choice opens next week on its own, by the device clock: days after the current
// week's Monday, and the hour (the API's OPENS_EARLY). "When the week starts" never opens it early.
const PLAN_NEXT_WEEK_AT: Partial<Record<PlanNextWeek, { day: number; hour: number }>> = {
  fridayEvening: { day: 4, hour: 18 },
  saturdayMorning: { day: 5, hour: 7 },
  sundayEvening: { day: 6, hour: 18 },
}

// Once the person has planned it, or their chosen moment has passed, as the API's catch_up:
// opened on the first read after that moment, and open from then on whatever is chosen after.
function nextWeekOpen(): boolean {
  const next = weekAfter(thisWeek())
  if (store.plannedNext?.week === next) return true
  const at = PLAN_NEXT_WEEK_AT[store.settings.planNextWeek]
  if (!at) return false
  const opensAt = addDays(fromLocalDay(thisWeek()), at.day)
  opensAt.setHours(at.hour, 0, 0, 0)
  if (new Date() < opensAt) return false
  store.plannedNext = { week: next, on: toLocalDay(new Date()) }
  return true
}

// A goal as the API sends it: with its latest target, and whether it has slipped.
function goalOut(goal: StoredGoal): Goal {
  const slipped = goal.status === 'active' && goal.deadline !== null && goal.deadline < toLocalDay(new Date())
  return { ...goal, slipped, weeklyTarget: latestTarget(goal.id) ?? null }
}

// As listGoals sends it: "2 of 6" is milestones hit plus the goal itself. A
// reached goal counts complete: milestones never checked in were passed on the way.
function listedGoal(goal: StoredGoal): ListedGoal {
  return { ...goalOut(goal), progress: progressOf(goal), weekProgress: weekProgressOf(goal) }
}

// A one-off goal's steps: its tasks in hand order (the order added, until reordered), dropped
// ones left out.
function stepsOf(goal: StoredGoal): StoredTask[] {
  if (goal.type !== 'oneOff') return []
  return store.tasks.filter((task) => task.goalId === goal.id && task.state !== 'dropped')
}

// "2 of 6": milestones hit plus the goal itself, or a one-off goal's steps done. A reached goal
// counts complete.
function progressOf(goal: StoredGoal): ListedGoal['progress'] {
  if (goal.type === 'oneOff') {
    const steps = stepsOf(goal)
    const of = steps.length
    return { hit: goal.status === 'reached' ? of : steps.filter(isDone).length, of }
  }
  const milestones = milestonesOf(goal.id)
  const of = milestones.length + 1
  const hit = goal.status === 'reached' ? of : milestones.filter((milestone) => milestone.status === 'hit').length
  return { hit, of }
}

// A target change adds a row, or updates this week's; the latest is the one shown.
// The target in force in a week: the latest that starts by then.
function targetIn(goalId: string, week: string): WeeklyTarget | undefined {
  const row = store.weeklyTargets
    .filter((target) => target.goalId === goalId && target.effectiveFrom <= week)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0]
  if (!row) return undefined
  const { goalId: _goalId, ...target } = row
  return target
}

function latestTarget(goalId: string): WeeklyTarget | undefined {
  const row = store.weeklyTargets
    .filter((target) => target.goalId === goalId)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0]
  if (!row) return undefined
  const { goalId: _goalId, ...target } = row
  return target
}

function findAspiration(aspirationId: string): Aspiration {
  const aspiration = store.aspirations.find((candidate) => candidate.id === aspirationId)
  if (!aspiration) throw new NotFoundError(`No aspiration with id ${aspirationId}`)
  return aspiration
}

function findGoal(goalId: string): StoredGoal {
  const goal = store.goals.find((candidate) => candidate.id === goalId)
  if (!goal) throw new NotFoundError(`No goal with id ${goalId}`)
  return goal
}

function findMilestone(milestoneId: string): StoredMilestone {
  const milestone = store.milestones.find((candidate) => candidate.id === milestoneId)
  if (!milestone) throw new NotFoundError(`No milestone with id ${milestoneId}`)
  return milestone
}

// New work can only go to an active goal, as the Add sheet's picker offers.
function findActiveGoal(goalId: string): StoredGoal {
  const goal = findGoal(goalId)
  if (goal.status !== 'active') throw new Error(`${goalId} is ${goal.status}`)
  return goal
}

// In the goal's order.
function milestonesOf(goalId: string): StoredMilestone[] {
  return store.milestones.filter((milestone) => milestone.goalId === goalId)
}

// As the API sends one: numbered in the goal's order, with its latest
// check-in's result while it's hit or not yet. A hit is always a milestone's
// last check-in, so the newest is the one.
function milestoneOut(milestone: StoredMilestone): Milestone {
  const { goalId, ...fields } = milestone
  const position = milestonesOf(goalId).indexOf(milestone) + 1
  if (milestone.status === 'upcoming') return { ...fields, position, result: null }
  const latest = newest(store.checkIns.filter((checkIn) => checkIn.milestoneId === milestone.id))
  return { ...fields, position, result: latest?.result ?? null }
}

// "Latest" on the goal's page: its newest check-in with a result.
function latestResult(goalId: string): GoalDetail['latest'] {
  const latest = newest(store.checkIns.filter((checkIn) => checkIn.goalId === goalId && checkIn.result))
  return latest ? { result: latest.result!, checkedInOn: latest.checkedInOn } : null
}

// The latest day; on the same day, the one kept last.
function newest(checkIns: StoredCheckIn[]): StoredCheckIn | undefined {
  return checkIns.reduce<StoredCheckIn | undefined>(
    (latest, checkIn) => (!latest || checkIn.checkedInOn >= latest.checkedInOn ? checkIn : latest),
    undefined,
  )
}

// The rule setWeeklyTarget enforces, for a new goal.
function checkedTarget(type: Goal['type'], target: WeeklyTargetInput): Omit<WeeklyTarget, 'effectiveFrom'> {
  if (type !== 'building') throw new Error('Only a building goal has a weekly target')
  const unit = target.unit.trim()
  if (!Number.isInteger(target.sessions) || target.sessions < 1 || target.sessions > MOST_SESSIONS) {
    throw new Error(`A weekly target is a whole number from 1 to ${MOST_SESSIONS}`)
  }
  if (!unit || unit.length > MOST_UNIT_LENGTH) throw new Error(`A weekly target needs a unit of at most ${MOST_UNIT_LENGTH} characters`)
  const amount = target.amount ?? null
  if (target.kind === 'amount' && (amount === null || amount <= 0 || amount > MOST_AMOUNT)) {
    throw new Error(`An amount target needs an amount above 0 and at most ${MOST_AMOUNT.toLocaleString('en-US')}`)
  }
  if (target.kind === 'count' && amount !== null) throw new Error('Only an amount target has an amount')
  return { kind: target.kind, sessions: target.sessions, amount, unit }
}

// As the API: each change is allowed from its own statuses, and sent again
// (the goal already there) returns the goal unchanged.
function changeStatus(goalId: string, from: GoalStatus[], to: GoalStatus, change: (goal: StoredGoal) => void): Goal {
  const goal = findGoal(goalId)
  if (goal.status !== to) {
    if (!from.includes(goal.status)) throw new Error(`${goalId} is ${goal.status}`)
    change(goal)
  }
  return structuredClone(goalOut(goal))
}

function finish(goal: StoredGoal, outcome: 'reached' | 'ended') {
  goal.status = outcome
  goal.endedOn = toLocalDay(new Date())
}

function comeBack(goal: StoredGoal) {
  goal.status = 'active'
  goal.endedOn = null
}

// Active or paused: a reached or ended goal can't be changed.
function findCurrentGoal(goalId: string): StoredGoal {
  const goal = findGoal(goalId)
  if (!isCurrentGoal(goal)) throw new Error(`${goalId} is ${goal.status}`)
  return goal
}

function pauseWork(goals: StoredGoal[], items: RecurringItem[]) {
  const pausing = goals.filter((goal) => goal.status === 'active')
  const goalIds = new Set(pausing.map((goal) => goal.id))
  const itemIds = new Set(items.map((item) => item.id))
  for (const goal of pausing) goal.status = 'paused'
  for (const item of items) item.active = false

  const weekOf = thisWeek()
  for (const task of store.tasks) {
    const belongs = goalIds.has(task.goalId ?? '') || itemIds.has(task.recurringItemId ?? '')
    if (belongs && task.week === weekOf && isWaiting(task)) task.setAside = true
  }
}

function isCurrentGoal(goal: StoredGoal): boolean {
  return goal.status === 'active' || goal.status === 'paused'
}

function findActiveAspiration(aspirationId: string): Aspiration {
  const aspiration = findAspiration(aspirationId)
  if (aspiration.status !== 'active') throw new Error(`${aspirationId} is retired`)
  return aspiration
}

// In priority order. Only active aspirations have a position.
function activeAspirations(): Aspiration[] {
  return store.aspirations
    .filter((aspiration) => aspiration.status === 'active')
    .sort((a, b) => a.position! - b.position!)
}

function findTask(taskId: string): StoredTask {
  const task = store.tasks.find((candidate) => candidate.id === taskId)
  if (!task) throw new NotFoundError(`No task with id ${taskId}`)
  return task
}

