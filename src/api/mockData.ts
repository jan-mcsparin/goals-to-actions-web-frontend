// The "Be fit / Be strong" example, built around a given day so the current
// week always has data. Only mockStore.ts imports this.
import { addDays, mondayOf, toLocalDay } from './dates.ts'
import type {
  Aspiration,
  Goal,
  Milestone,
  QuitDay,
  RecurringItem,
  Settings,
  Task,
  WeeklyTarget,
} from './types.ts'

// A goal as the mock stores it. slipped and weeklyTarget are worked out when
// it's read, as the API does.
export type StoredGoal = Omit<Goal, 'slipped' | 'weeklyTarget'>

// Each change is a row; a goal's weeklyTarget is its latest.
export type StoredWeeklyTarget = WeeklyTarget & { goalId: string }

// Kept in the goal's order. position and result are worked out when read.
export type StoredMilestone = Omit<Milestone, 'position' | 'result'> & { goalId: string }

// Every check-in is kept (#33); a milestone's result and the goal's Latest
// are read from them. milestoneId is null for the goal's own line.
export type StoredCheckIn = {
  id: string
  goalId: string
  milestoneId: string | null
  outcome: 'hit' | 'notYet'
  result: string | null
  checkedInOn: string
}

// A task as the mock stores it: the API's, plus whether it's set aside. The API sends a
// set-aside task with no week, like one that's waiting, and the mock needs to tell them apart.
// Like atClose, its aspiration and whether it's fixed to its day are stored empty and worked
// out when it's read, as the API does.
// It also keeps the weeks a task rolled over out of, and its day in each, which the API keeps as
// rows, so a closed week can still list it (spec 081).
export type StoredTask = Task & { setAside: boolean; rolledFrom?: RolledFrom[] }

export type RolledFrom = { week: string; plannedDay: string | null }

// A quitting goal's day, as the API's quit_days and urge_ratings rows together: one per
// goal and day, kept while either half is given.
export type StoredQuitDay = QuitDay

export type MockData = {
  aspirations: Aspiration[]
  goals: StoredGoal[]
  milestones: StoredMilestone[]
  checkIns: StoredCheckIn[]
  weeklyTargets: StoredWeeklyTarget[]
  recurringItems: RecurringItem[]
  tasks: StoredTask[]
  quitDays: StoredQuitDay[]
  settings: Settings
  // The last week wrapped up early, as the API's closed_through_week: the week after it is
  // current even on the Sunday evening before it starts.
  closedThrough: string | null
  // Next week opened ahead of its start (by planNextWeek or the setting), and the day it was.
  plannedNext: { week: string; on: string } | null
  // A week that starts before its Monday, from the day the week before was wrapped up (the
  // API's first_day): its leftover days.
  leftoverFrom: Record<string, string>
}

export function buildMockData(today: Date): MockData {
  const monday = mondayOf(today)
  const weekOf = toLocalDay(monday)
  const nextWeekOf = toLocalDay(addDays(monday, 7))
  const day = (offsetFromMonday: number) => toLocalDay(addDays(monday, offsetFromMonday))
  const todayDay = toLocalDay(today)

  const aspirations: Aspiration[] = [
    {
      id: 'asp-fit',
      name: 'Be fit',
      why: 'So I can keep skiing, biking and playing hockey at a high level for decades.',
      position: 1,
      status: 'active',
      createdAt: '2026-10-01T09:00:00Z',
      retiredOn: null,
    },
    {
      id: 'asp-home',
      name: 'Keep a calm home',
      why: null,
      position: 2,
      status: 'active',
      createdAt: '2026-10-01T09:05:00Z',
      retiredOn: null,
    },
    {
      id: 'asp-spanish',
      name: 'Speak Spanish',
      why: 'So I can talk with the family in Valencia.',
      position: null,
      status: 'retired',
      createdAt: '2026-03-02T09:00:00Z',
      retiredOn: '2026-09-15',
    },
  ]

  const goals: StoredGoal[] = [
    storedGoal({
      id: 'goal-strong',
      label: 'Be strong',
      measurableLine: 'Bench 175, squat 350, deadlift 400',
      type: 'building',
      baseline: 'Bench 145, squat 275, deadlift 315',
      status: 'active',
      startDate: '2026-10-05',
      aspirationId: 'asp-fit',
    }),
    storedGoal({
      id: 'goal-garage',
      label: 'Clear out the garage',
      measurableLine: 'The car fits in the garage',
      type: 'oneOff',
      status: 'active',
      startDate: '2026-11-02',
      deadline: toLocalDay(addDays(monday, 25)),
      aspirationId: 'asp-home',
    }),
    storedGoal({
      id: 'goal-endurance',
      label: 'Have endurance',
      measurableLine: 'Run 10k in under 50 minutes',
      type: 'building',
      baseline: '5k in 31 minutes',
      status: 'active',
      startDate: '2026-10-12',
      aspirationId: 'asp-fit',
    }),
    storedGoal({
      id: 'goal-look-good',
      label: 'Look good',
      measurableLine: 'Body fat at 15%',
      type: 'building',
      baseline: 'Body fat at 21%',
      status: 'active',
      startDate: '2026-10-12',
      // Slipped: its deadline, the Friday before this week, has passed (#36).
      deadline: toLocalDay(addDays(monday, -3)),
      aspirationId: 'asp-fit',
    }),
    storedGoal({
      id: 'goal-5k',
      label: 'Run a 5k',
      measurableLine: 'Finish a 5k without walking',
      type: 'building',
      status: 'reached',
      startDate: '2026-08-03',
      endedOn: '2026-10-10',
      aspirationId: 'asp-fit',
    }),
    storedGoal({
      id: 'goal-cook',
      label: 'Cook at home',
      measurableLine: 'Cook dinner at home 5 nights a week',
      type: 'building',
      status: 'paused',
      startDate: '2026-10-05',
      aspirationId: 'asp-home',
    }),
    storedGoal({
      id: 'goal-passport',
      label: 'Renew my passport',
      measurableLine: 'New passport in hand',
      type: 'oneOff',
      status: 'active',
      startDate: '2026-11-02',
      deadline: toLocalDay(addDays(monday, 40)),
    }),
    storedGoal({
      id: 'goal-taxes',
      label: 'File my taxes',
      measurableLine: 'Return filed and accepted',
      type: 'oneOff',
      status: 'reached',
      startDate: '2026-02-01',
      endedOn: '2026-04-06',
    }),
    storedGoal({
      id: 'goal-spanish-a2',
      label: 'Hold a conversation',
      measurableLine: 'Pass the A2 exam',
      type: 'building',
      status: 'reached',
      startDate: '2026-03-02',
      endedOn: '2026-08-20',
      aspirationId: 'asp-spanish',
    }),
  ]

  const milestones: StoredMilestone[] = [
    {
      id: 'ms-strong-1',
      goalId: 'goal-strong',
      measurableLine: 'Bench 150, squat 285, deadlift 325',
      status: 'hit',
      targetDate: '2026-11-02',
    },
    {
      id: 'ms-strong-2',
      goalId: 'goal-strong',
      measurableLine: 'Bench 155, squat 300, deadlift 345',
      status: 'notYet',
      targetDate: day(-3),
    },
    {
      id: 'ms-strong-3',
      goalId: 'goal-strong',
      measurableLine: 'Bench 160, squat 310, deadlift 355',
      status: 'upcoming',
      targetDate: toLocalDay(addDays(monday, 21)),
    },
    upcoming('ms-strong-4', 'goal-strong', 'Bench 165, squat 325, deadlift 370'),
    upcoming('ms-strong-5', 'goal-strong', 'Bench 170, squat 340, deadlift 385'),
    hit('ms-endurance-1', 'goal-endurance', 'Run 5k without stopping', '2026-10-19'),
    hit('ms-endurance-2', 'goal-endurance', 'Run 10k, any pace', '2026-11-02'),
    upcoming('ms-endurance-3', 'goal-endurance', 'Run 10k in under 55 minutes'),
    upcoming('ms-look-good-1', 'goal-look-good', 'Body fat at 19%'),
    upcoming('ms-look-good-2', 'goal-look-good', 'Body fat at 17%'),
  ]

  // One for each milestone that's hit or not yet, on its date.
  const checkIns: StoredCheckIn[] = [
    checkIn('ms-strong-1', 'goal-strong', 'hit', '2026-11-02', 'Bench 150, squat 290, deadlift 330'),
    checkIn('ms-strong-2', 'goal-strong', 'notYet', day(-3), 'Bench 152, squat 300, deadlift 340'),
    ...milestones
      .filter((milestone) => milestone.status === 'hit' && milestone.goalId !== 'goal-strong')
      .map((milestone) => checkIn(milestone.id, milestone.goalId, 'hit', milestone.targetDate!)),
  ]

  const weeklyTargets: StoredWeeklyTarget[] = [
    countTarget('goal-strong', 3, 'lifting sessions', '2026-10-05'),
    countTarget('goal-endurance', 2, 'runs', '2026-10-12'),
    // From this week an amount (#32); earlier weeks keep their count.
    { goalId: 'goal-endurance', kind: 'amount', sessions: 2, amount: 10, unit: 'miles', effectiveFrom: weekOf },
  ]

  const recurringItems: RecurringItem[] = [
    {
      id: 'rec-trash',
      name: 'Take out the trash',
      aspirationId: 'asp-home',
      fromGoalId: null,
      schedule: { kind: 'weekly', weekdays: ['tuesday'] },
      startsOn: '2026-10-01',
      active: true,
      createdAt: '2026-10-01T09:10:00Z',
    },
    {
      id: 'rec-laundry',
      name: 'Laundry',
      aspirationId: 'asp-home',
      fromGoalId: null,
      schedule: { kind: 'flexible', times: 1, period: 'week' },
      startsOn: '2026-10-01',
      active: true,
      createdAt: '2026-10-01T09:11:00Z',
    },
    {
      id: 'rec-rent',
      name: 'Pay rent',
      aspirationId: null,
      fromGoalId: null,
      schedule: { kind: 'monthly', dayOfMonth: 1 },
      startsOn: '2026-10-01',
      active: true,
      createdAt: '2026-10-01T09:12:00Z',
    },
    {
      id: 'rec-stretch',
      name: 'Stretch',
      aspirationId: 'asp-fit',
      fromGoalId: null,
      schedule: { kind: 'flexible', times: 3, period: 'week' },
      startsOn: '2026-10-01',
      active: true,
      createdAt: '2026-10-01T09:13:00Z',
    },
    {
      id: 'rec-hockey',
      name: 'Hockey',
      aspirationId: 'asp-fit',
      fromGoalId: null,
      schedule: { kind: 'weekly', weekdays: ['sunday'] },
      startsOn: '2026-10-01',
      active: true,
      createdAt: '2026-10-01T09:14:00Z',
    },
  ]

  const taskRows: TaskFields[] = [
    {
      id: 'task-lift-mon',
      title: 'Lift: squat day',
      state: 'done',
      week: weekOf,
      plannedDay: day(0),
      goalId: 'goal-strong',
      completedAt: atTime(monday, 18, 40),
    },
    {
      id: 'task-run-mon',
      title: 'Run: easy 5k',
      state: 'done',
      week: weekOf,
      plannedDay: day(0),
      goalId: 'goal-endurance',
      completedAt: atTime(monday, 7, 10),
      valueLogged: 3.1,
    },
    {
      id: 'task-trash',
      title: 'Take out the trash',
      week: weekOf,
      plannedDay: day(1),
      timeOfDay: { kind: 'by', time: '07:00' },
      recurringItemId: 'rec-trash',
    },
    {
      id: 'task-move-car',
      title: 'Move the car for street sweeping',
      week: weekOf,
      plannedDay: todayDay,
      timeOfDay: { kind: 'by', time: '07:00' },
    },
    {
      id: 'task-lift-today',
      title: 'Lift: bench day',
      week: weekOf,
      plannedDay: todayDay,
      timeOfDay: { kind: 'at', time: '18:00' },
      goalId: 'goal-strong',
    },
    {
      id: 'task-laundry',
      title: 'Laundry',
      week: weekOf,
      plannedDay: todayDay,
      recurringItemId: 'rec-laundry',
    },
    {
      id: 'task-ballot',
      title: 'Fill out my ballot',
      week: weekOf,
      plannedDay: todayDay,
      dueDate: toLocalDay(addDays(today, 2)),
    },
    {
      id: 'task-plan-mon',
      title: 'Plan the week',
      state: 'done',
      week: weekOf,
      plannedDay: day(0),
      completedAt: atTime(monday, 8, 15),
    },
    {
      id: 'task-groceries',
      title: 'Groceries',
      week: weekOf,
      plannedDay: day(3),
    },
    // A busy Thursday, for checking long lists, scrolling and row menus.
    {
      id: 'task-plants',
      title: 'Water the plants',
      week: weekOf,
      plannedDay: day(3),
      timeOfDay: { kind: 'by', time: '08:00' },
    },
    {
      id: 'task-dentist-appt',
      title: 'Dentist appointment',
      week: weekOf,
      plannedDay: day(3),
      timeOfDay: { kind: 'at', time: '10:30' },
    },
    {
      id: 'task-library',
      title: 'Return library books',
      week: weekOf,
      plannedDay: day(3),
    },
    {
      id: 'task-plumber',
      title: 'Call the plumber about the kitchen sink',
      week: weekOf,
      plannedDay: day(3),
    },
    {
      id: 'task-dry-cleaning',
      title: 'Pick up dry cleaning',
      week: weekOf,
      plannedDay: day(3),
      timeOfDay: { kind: 'by', time: '17:00' },
    },
    {
      id: 'task-donate-bikes',
      title: 'Donate the old bikes',
      week: weekOf,
      plannedDay: day(3),
    },
    {
      id: 'task-sweep-garage',
      title: 'Sweep the garage floor',
      week: weekOf,
      plannedDay: day(3),
    },
    {
      id: 'task-lease',
      title: 'Reply to the landlord about renewing the lease before the end of the month',
      week: weekOf,
      plannedDay: day(3),
    },
    {
      id: 'task-backup',
      title: 'Back up the laptop',
      week: weekOf,
      plannedDay: day(3),
    },
    {
      id: 'task-meal-prep',
      title: 'Meal prep for the weekend',
      week: weekOf,
      plannedDay: day(3),
      timeOfDay: { kind: 'at', time: '19:00' },
    },
    // A one-off goal's steps are its tasks, added by hand (#31): three done two weeks ago, one
    // on a day, one in the bank and one waiting with no date.
    ...['Empty the left wall', 'Sort into keep, donate and dump', 'Sell the table saw'].map((title, index) => ({
      id: `task-garage-step-${index + 1}`,
      title,
      state: 'done' as const,
      week: day(-14),
      plannedDay: day(-13 + 2 * index),
      goalId: 'goal-garage',
      origin: 'byHand' as const,
      completedAt: atTime(addDays(monday, -13 + 2 * index), 18, 0),
    })),
    {
      id: 'task-dump',
      title: 'Haul boxes to the dump',
      week: weekOf,
      plannedDay: day(4),
      goalId: 'goal-garage',
      origin: 'byHand',
      placedByHand: true,
    },
    {
      id: 'task-bathroom',
      title: 'Clean the bathroom',
      week: weekOf,
      plannedDay: day(5),
    },
    {
      id: 'task-lift-bank',
      title: 'Lift: deadlift day',
      plannedDay: null,
      week: weekOf,
      goalId: 'goal-strong',
    },
    {
      id: 'task-garage-shelves',
      title: 'Sort the garage shelves',
      plannedDay: null,
      week: weekOf,
      goalId: 'goal-garage',
      origin: 'byHand',
    },
    { id: 'task-shelves-up', title: 'Put up the shelves', goalId: 'goal-garage', origin: 'byHand' },
    // The passport's two steps wait: one with no date, one due in a later week.
    { id: 'task-passport-photos', title: 'Get new passport photos', goalId: 'goal-passport', origin: 'byHand' },
    {
      id: 'task-passport-mail',
      title: 'Mail the renewal form',
      goalId: 'goal-passport',
      origin: 'byHand',
      dueDate: day(31),
    },
    {
      id: 'task-dentist',
      title: 'Call the dentist',
      plannedDay: null,
      week: weekOf,
      carriedOver: 2,
      stillMatters: true,
      // Last Thursday it was on a day, so that past day has a task to tick off late (spec 081).
      rolledFrom: [{ week: day(-7), plannedDay: day(-4) }],
    },
    {
      id: 'task-run-bank',
      title: 'Run: intervals',
      plannedDay: null,
      week: weekOf,
      goalId: 'goal-endurance',
    },
    // Next week, once it opens: the bank only, as ADR-013 leaves placing to the planner (#10).
    { id: 'task-next-lift', title: 'Lift: squat day', week: nextWeekOf, goalId: 'goal-strong' },
    { id: 'task-next-lift-2', title: 'Lift: deadlift day', week: nextWeekOf, goalId: 'goal-strong' },
    { id: 'task-next-run', title: 'Run: easy 5k', week: nextWeekOf, goalId: 'goal-endurance' },
    { id: 'task-next-trash', title: 'Take out the trash', week: nextWeekOf, recurringItemId: 'rec-trash' },
    // Last week, closed: a run done and a lift that lapsed, so Week has a week to step back to.
    {
      id: 'task-last-run',
      title: 'Run: long 8k',
      state: 'done',
      week: day(-7),
      plannedDay: day(-5),
      goalId: 'goal-endurance',
      completedAt: atTime(addDays(monday, -5), 7, 0),
    },
    { id: 'task-last-lift', title: 'Lift: pull day', state: 'lapsed', week: day(-7), plannedDay: day(-4), goalId: 'goal-strong' },
  ]
  const tasks = taskRows.map(storedTask)

  const settings: Settings = { intensity: 'normal', planNextWeek: 'whenWeekStarts' }

  return { aspirations, goals, milestones, checkIns, weeklyTargets, recurringItems, tasks, quitDays: [], settings, closedThrough: null, plannedNext: null, leftoverFrom: {} }
}

type TaskFields = Pick<StoredTask, 'id' | 'title'> & Partial<StoredTask>

// A task as the API sends it: open, in this week's bank, until the fields say otherwise.
function storedTask(fields: TaskFields): StoredTask {
  const state = fields.state ?? 'open'
  return {
    origin: fields.goalId ? 'weeklyTarget' : fields.recurringItemId ? 'recurringItem' : 'byHand',
    state,
    goalId: null,
    goalLabel: null,
    aspiration: null,
    recurringItemId: null,
    fixedDay: false,
    dueDate: null,
    timeOfDay: null,
    valueLogged: null,
    completedAt: null,
    completedOn: state === 'done' ? (fields.plannedDay ?? null) : null,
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

type GoalFields = Pick<StoredGoal, 'id' | 'label' | 'measurableLine' | 'type' | 'status' | 'startDate'> &
  Partial<StoredGoal>

function storedGoal(fields: GoalFields): StoredGoal {
  return {
    aspirationId: null,
    baseline: null,
    deadline: null,
    endedOn: null,
    createdAt: `${fields.startDate}T12:00:00.000Z`,
    ...fields,
  }
}

function countTarget(goalId: string, sessions: number, unit: string, effectiveFrom: string): StoredWeeklyTarget {
  return { goalId, kind: 'count', sessions, amount: null, unit, effectiveFrom }
}

function hit(id: string, goalId: string, measurableLine: string, on: string): StoredMilestone {
  return { id, goalId, measurableLine, status: 'hit', targetDate: on }
}

function upcoming(id: string, goalId: string, measurableLine: string): StoredMilestone {
  return { id, goalId, measurableLine, status: 'upcoming', targetDate: null }
}

function checkIn(
  milestoneId: string,
  goalId: string,
  outcome: StoredCheckIn['outcome'],
  checkedInOn: string,
  result: string | null = null,
): StoredCheckIn {
  return { id: `ci-${milestoneId}-${outcome}`, goalId, milestoneId, outcome, result, checkedInOn }
}

function atTime(day: Date, hours: number, minutes: number): string {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes).toISOString()
}
