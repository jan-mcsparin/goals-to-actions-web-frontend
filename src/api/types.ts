// The API's types where it has defined them, from the generated openapi.ts
// (`npm run api:types`); the rest are hand-written for the click-through until
// their screens move to the API, and follow ../docs/data-model.md.
// Days are local 'YYYY-MM-DD' strings; instants are full ISO timestamps.
import type { components } from './openapi.ts'

type Schemas = components['schemas']

// What the phone saw when a task was checked off: the moment, and the local day
// it counts for (12:30 a.m. is the new day). Made once, at the tap, and sent as
// it was, even if the save happens later.
export type CheckOff = Schemas['CheckOff']

// What the browser's passkey functions take, as JSON, and the challenge to
// send back with the passkey made or used.
export type PasskeyOptions = Schemas['PasskeyOptions']

// Empty fields are null. Only active aspirations have a position (1, 2, …
// with no gaps); only retired ones have retiredOn, a day.
export type Aspiration = Schemas['Aspiration']
export type AspirationStatus = Aspiration['status']

// Empty fields are null. weeklyTarget is the latest target (building goals
// only); slipped is worked out by the API: active, with its deadline passed.
export type Goal = Schemas['Goal']
export type GoalType = Goal['type']
export type GoalStatus = Goal['status']

// What adding a goal or changing its target returns: the goal, and how many of its sessions the
// target's week has (one a day, so fewer than the target late in the week).
export type SavedGoal = Schemas['SavedGoal']

// A goal's edit, sent whole: what the person typed and its deadline. Type and start don't change.
export type GoalEdit = Schemas['GoalEdit']

// A goal as listGoals sends it, with "2 of 6": milestones hit plus the goal
// itself, which a reached goal fills.
export type ListedGoal = Schemas['ListedGoal']

// In the goal's order (position 1, 2, …). result is its latest check-in's,
// hit or not yet; null while it's upcoming.
export type Milestone = Schemas['Milestone']
export type MilestoneStatus = Milestone['status']

// A count ("3 lifting sessions") or an amount over a number of sessions ("25
// miles over 4 sessions"). Progress is tasks done, or the values logged on them,
// out of the sessions or the amount.
export type WeeklyTarget = Schemas['WeeklyTarget']
export type WeeklyTargetInput = Schemas['WeeklyTargetInput']
export type WeekProgress = Schemas['WeekProgress']

// Weekly on a weekday, monthly on a day from the 1st to the 28th, or flexible:
// 1 to 6 times a week, or once every two weeks or once a month.
export type Schedule = Schemas['RecurringItem']['schedule']

// Planned as goal work under its aspiration; with none (null), maintenance in
// Keep life running. startsOn is the first day it can be due.
export type RecurringItem = Schemas['RecurringItem']

export type TimeOfDay = Schemas['TimeOfDay']

// A task as the API sends it. `plannedDay` is empty in the bank, and `week` is empty while it
// waits (the upcoming list) or is set aside.
export type Task = Schemas['Task']

// A task's edit, sent whole: title, due date and time. Where it is doesn't change. Queued; refused
// (409) once the task is done, dropped or lapsed.
export type TaskEdit = Schemas['TaskEdit']

// A swap: the task goes to its week's bank, the bank task onto the day. `bankWeek` names the bank
// task's week when it's another (this week's bank, for a task in next week).
export type Swap = Schemas['Swap']

// What "Still matter?" sends: keep it, put it on a day (as placeTask does), or drop it.
export type StillMattersAnswer = Schemas['KeepIt'] | Schemas['ScheduleIt'] | Schemas['DropIt']

// What the Add sheet sends to addTask. With a day it's placed there by hand; a day no longer
// allowed, or none, saves it in a bank. The server picks the week from the due date.
export type NewTask = Schemas['NewTask']

// What the Add sheet sends to createGoal. A building goal sends its target too.
export type NewGoal = Schemas['NewGoal']

// What Move the date and Adjust the milestone send: the line and date, whole.
export type MilestoneEdit = Schemas['MilestoneEdit']

// What the Add sheet sends to addAspiration. It goes last in priority.
export type NewAspiration = Schemas['AspirationInput']

// What the Add sheet sends to addRecurringItem. Without an aspiration it
// belongs to Keep life running.
export type NewRecurringItem = Schemas['NewRecurringItem']
// What an edit sends, whole: the goal it came from and whether it's on don't change here.
export type RecurringItemEdit = Schemas['RecurringItemEdit']

// Free time has no setting: it's whatever the intensity's task cap leaves open.
// Weeks always start Monday, so that's no setting either.
export type Settings = Schemas['Settings']
export type Intensity = Settings['intensity']
// If the person hasn't planned next week, when it opens on its own.
export type PlanNextWeek = Settings['planNextWeek']

// The plan read (ADR-010): every task in a week, on a day then in the bank, done ones
// included; each active building goal with a target that week and its progress; each day's
// cap and whether it's full; and the quitting goals' days (#37). Today, any day and the bank
// are drawn from it.
export type Week = Schemas['Week']
// A re-plan's answer: the week, and each task the app moved (`fromDay` empty for the bank).
// Sent back as they came, the moves undo it (spec 123).
export type Replanned = Schemas['Replanned']
export type Move = Schemas['Move']
export type WeekGoal = Schemas['WeekGoal']

// How full a week is (product rule 11), and each day of an opened week. A week that hasn't
// opened also lists what's known: its fixed-day items, check-in dates and deadlines.
export type WeekCounts = Schemas['WeekCounts']
export type DayCounts = Schemas['DayCounts']
export type Occurrence = Schemas['Occurrence']
export type CheckInDate = Schemas['CheckInDate']
export type GoalDeadline = Schemas['GoalDeadline']

// Coming up (spec 083): the 12 weeks after the current one, each with its counts and what's
// dated in it. Read online only, never stored.
export type ComingUp = Schemas['ComingUp']
export type ComingUpWeek = Schemas['ComingUpWeek']

// A quitting goal's day: held or not, and the urge, each empty when not given. Empty is
// unknown, never a slip. The week read carries each active quitting goal's days of the week.
export type QuitDay = Schemas['QuitDay']
export type UrgeLevel = NonNullable<QuitDay['urge']>
export type WeekQuitGoal = Schemas['WeekQuitGoal']

// The goal page's record: the last 28 days, newest first; the held answers since the last
// no; and the days before today in that run with no answer.
export type QuitRecord = Schemas['QuitRecord']

// What the Add sheet's pickers offer: aspirations and goals, as their lists send them.
export type AddChoices = {
  aspirations: Aspiration[] // active and retired; the picker keeps the active ones
  goals: ListedGoal[] // every status; the picker keeps the active ones
}

// Everything the Aspirations tab shows, as records. Ordering, grouping and
// counting are left to domain/aspirations.ts.
export type AspirationsOverview = {
  aspirations: Aspiration[] // active and retired
  goals: ListedGoal[] // every status
  recurringItems: RecurringItem[] // on and off
  weekGoals: WeekGoal[] // the current week's goals, as its read sends them, with their progress
}

// One aspiration's page, as records. Laid out by domain/aspiration.ts.
export type AspirationDetail = {
  aspiration: Aspiration
  goals: ListedGoal[] // its goals, every status
  recurringItems: RecurringItem[] // its items, active or not
  weekGoals: WeekGoal[] // the current week's goals under it, with their progress
  activeCount: number // active aspirations, for "1st of 3"
}

// One goal's page, as records. Laid out by domain/goalDetail.ts.
// The API's page: the goal, its aspiration's name, its milestones, "2 of 6"
// (a reached goal complete) and the latest check-in with a result.
export type GoalDetail = Schemas['GoalPage']
export type AspirationRef = Schemas['AspirationRef']

// Coming up's page, as records: its weeks, and which goals are one-off, so a step reads
// "Step · Plan the ski trip". Laid out by domain/comingUp.ts.
export type ComingUpRead = {
  weeks: ComingUpWeek[]
  oneOffGoalIds: string[]
}

// Keep life running: what has to happen but rolls up to no goal or aspiration.
export type Upkeep = {
  recurringItems: RecurringItem[] // with no aspiration, on and off
  tasks: Task[] // not done, no goal and no recurring item, this week and later
}
