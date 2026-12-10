// What the Week screen shows, worked out from the week read: progress and pacing
// per goal, a line per day, and which days a bank task can go on.
import { addDays, fromLocalDay, toLocalDay, weekAfter } from '../api/dates.ts'
import { dateLabel, dateRange } from './dateLabel.ts'
import type { DayCounts, Task, Week, WeekCounts, WeekGoal } from '../api/types.ts'
import { progressLine } from './targets.ts'
import { inDayOrder, timeLabel } from './today.ts'
import { isDone, isOnDay, isPlanned, type CountedAs } from './tasks'

export type Pacing = {
  done: number
  plannedAhead: number
  target: number
  daysLeft: number
}

export type ProgressRow = {
  goalId: string
  title: string
  done: number
  target: number
  // "1 of 3", or for an amount target "14 of 25 miles".
  count: string
  // None for a closed week short of its target: no days are left to pace against.
  pacing?: string
}

export type DaySummary = {
  date: string
  weekday: string
  summary: string
  allDone: boolean
  // At the cap set by intensity, as the week read says. A guide only: nothing is refused.
  full: boolean
  isToday: boolean
  isPast: boolean
  // The day bar: the day's tasks by origin against the intensity cap. None for a week that
  // hasn't opened.
  fullness: { counts: DayCounts; cap: number } | null
}

export type PickableDay = { date: string; label: string }

// Never a warning: behind is only ever "N more to plan".
export function pacingLine({ done, plannedAhead, target, daysLeft }: Pacing): string {
  if (done >= target) return 'Done for the week'
  return aheadLine(daysLeft, target - done - plannedAhead)
}

// An amount target is done by its total, but what's left to plan is sessions: those are what
// go on days (#32). Every session done with the total short reads as on pace, never as behind.
function amountPacingLine(reached: boolean, sessions: Pacing): string {
  if (reached) return 'Done for the week'
  return aheadLine(sessions.daysLeft, sessions.target - sessions.done - sessions.plannedAhead)
}

function aheadLine(daysLeft: number, toPlan: number): string {
  const days = daysLeftLabel(daysLeft)
  return toPlan <= 0 ? `${days} · on pace` : `${days} · ${toPlan} more to plan`
}

// Today through Sunday.
// Today through Sunday of a week as read: its leftover days count after a mid-week wrap-up.
export function daysLeftIn(plan: Pick<Week, 'week' | 'days'>, today: string): number {
  return datesOf(plan).filter((day) => day >= today).length
}

export function daysLeftLabel(count: number): string {
  return `${count} ${count === 1 ? 'day' : 'days'} left`
}

// Done and the target are the API's; this only words the pacing from the tasks still ahead.
// A closed week says only that a goal was done, never what's left to plan (web-frontend #147).
export function weekProgress(plan: Week, today: string): ProgressRow[] {
  const closed = plan.status === 'closed'
  const left = closed ? 0 : daysLeftIn(plan, today)
  return byPriority(plan.goals).map((goal) => {
    const goalTasks = plan.tasks.filter((task) => task.goalId === goal.id)
    const plannedAhead = goalTasks.filter((task) => isPlannedOnOrAfter(task, today)).length
    const { done, of } = goal.progress
    const isAmount = goal.weeklyTarget.kind === 'amount'
    const sessions = { done: goalTasks.filter(isDone).length, plannedAhead, target: goal.weeklyTarget.sessions, daysLeft: left }
    return {
      goalId: goal.id,
      title: goal.aspiration ? `${goal.label} · ${goal.aspiration.name}` : goal.label,
      done,
      target: of,
      count: progressLine(goal.progress, isAmount ? goal.weeklyTarget : undefined),
      pacing: closed
        ? closedPacingLine(done >= of)
        : isAmount
          ? amountPacingLine(done >= of, sessions)
          : pacingLine({ done, plannedAhead, target: of, daysLeft: left }),
    }
  })
}

// A closed week has nothing left to plan: it says only that a goal was done.
function closedPacingLine(reached: boolean): string | undefined {
  return reached ? 'Done for the week' : undefined
}

// In their aspiration's priority order; goals under none, or a retired one, last.
function byPriority(goals: WeekGoal[]): WeekGoal[] {
  const priorityOf = (goal: WeekGoal) => goal.aspiration?.position ?? Infinity
  return [...goals].sort((a, b) => priorityOf(a) - priorityOf(b))
}

export function daySummaries(plan: Week, today: string): DaySummary[] {
  return datesOf(plan).map((date) => {
    const tasks = inDayOrder(plan.tasks.filter((task) => wasOnDay(task, date)))
    const mark = plan.days.find((day) => day.day === date)
    return {
      date,
      weekday: weekdayOf(date, plan.week),
      summary: tasks.length ? tasks.map(summaryTitle).join(' · ') : 'Free day',
      allDone: tasks.length > 0 && tasks.every(isDone),
      full: mark?.full ?? false,
      // After a wrap-up, today is in the new week, not the closed one (web-frontend #147).
      isToday: date === today && plan.status !== 'closed',
      // A closed week is over, its days after a mid-week wrap-up included.
      isPast: date < today || plan.status === 'closed',
      fullness: mark?.counts ? { counts: mark.counts, cap: mark.cap } : null,
    }
  })
}

// A week that hasn't opened: each day's tasks, then what's known of it (product rule 12).
// Never full or done: most of its work isn't placed yet.
export function knownDaySummaries(plan: Week, today: string): DaySummary[] {
  return datesOf(plan).map((date) => {
    const known = [
      ...inDayOrder(plan.tasks.filter((task) => isOnDay(task, date))).map(summaryTitle),
      ...plan.occurrences.filter((item) => item.day === date).map((item) => item.title),
      ...plan.checkIns.filter((checkIn) => checkIn.day === date).map((checkIn) => `Check in: ${checkIn.goalLabel}`),
      ...plan.deadlines.filter((deadline) => deadline.day === date).map((deadline) => `Deadline: ${deadline.goalLabel}`),
    ]
    return {
      date,
      weekday: weekdayOf(date, plan.week),
      summary: known.length ? known.join(' · ') : 'Nothing set yet',
      allDone: false,
      full: false,
      isToday: date === today,
      isPast: date < today,
      fullness: null,
    }
  })
}

// "This week", "Last week", "Next week", else "Week of Dec 7" ("Week of Jan 4, 2027" in another year).
export function weekTitle(week: string, current: string, today: string): string {
  if (week === current) return 'This week'
  if (week === weekAfter(current)) return 'Next week'
  if (weekAfter(week) === current) return 'Last week'
  return `Week of ${dateLabel(week, today)}`
}

// Planning next week (spec 118): offered on this week's header, on Week only, never prompted.
export function nextWeekLinkLabel(nextWeekOpen: boolean): string {
  return nextWeekOpen ? 'Next week' : 'Plan next week'
}

// Over the counts of a week that hasn't opened: what opening it would place, not what's there.
export const EXPECTED_COUNTS = 'Expected, from your goals and recurring items'

export type WeekNote = { text: string; canPlan: boolean }

const ADDED_JOINS_BANK = "Anything you added that's still undone this week joins the bank when the week turns."

// The note at the top of next week or a later one; none for this week or a past one.
export function weekNote(plan: Pick<Week, 'week' | 'status' | 'plannedOn'>, current: string, today: string): WeekNote | undefined {
  const isNext = plan.week === weekAfter(current)
  if (plan.status === 'notOpen') {
    return isNext
      ? {
          text: "Only what's set to a day shows here so far. Plan it whenever you like, today included; if you don't, it's planned when the week starts.",
          canPlan: true,
        }
      : {
          text: "Only what's set to a day shows here so far. Recurring work is placed when that week is planned, or when it starts.",
          canPlan: false,
        }
  }
  if (!isNext) return undefined
  const planned = plan.plannedOn ? `Planned ${dateLabel(plan.plannedOn, today, 'long')}. ` : ''
  return { text: `${planned}Move anything you like. ${ADDED_JOINS_BANK}`, canPlan: false }
}

// The note on a day of next week or a later one.
export function dayNote(plan: Pick<Week, 'week' | 'status'>, current: string): string | undefined {
  const isNext = plan.week === weekAfter(current)
  if (plan.status === 'notOpen') {
    return isNext
      ? "Only what's set so far. Recurring work is placed when you plan next week, or when it starts."
      : "Only what's set so far. Recurring work is placed when that week is planned, or when it starts."
  }
  return isNext ? 'Next week is planned. Move anything you like.' : undefined
}

// How far the arrows go: back to the first week with rows, forward as far as Coming up.
export const WEEKS_AHEAD = 12

export function weekLimits(current: string, firstWeek: string | null): { first: string; last: string } {
  const first = firstWeek !== null && firstWeek < current ? firstWeek : current
  return { first, last: toLocalDay(addDays(fromLocalDay(current), WEEKS_AHEAD * 7)) }
}

export type Origin = CountedAs
export type CountPart = { origin: Origin; text: string }
export type Segment = { origin: Origin; share: number }

// "8 for 3 goals · 5 upkeep · 2 added": the three parts always show, so the line keeps its shape.
// Goal work from recurring items under an aspiration alone has no goals to name: "3 for goals".
export function countsLine({ goalSessions, goals, upkeep, added }: WeekCounts): CountPart[] {
  const goalPart = goals === 0 ? `${goalSessions} for goals` : `${goalSessions} for ${goals} ${goals === 1 ? 'goal' : 'goals'}`
  return [
    { origin: 'goalSessions', text: goalPart },
    { origin: 'upkeep', text: `${upkeep} upkeep` },
    { origin: 'added', text: `${added} added` },
  ]
}

// A typical week, fixed so weeks compare with each other. Past it a bar is just full.
export const TYPICAL_WEEK = 25

// Each origin's share of the bar, in order; full past `against`, never more.
export function barSegments({ goalSessions, upkeep, added }: DayCounts, against: number): Segment[] {
  const whole = Math.max(against, goalSessions + upkeep + added)
  return [
    { origin: 'goalSessions', share: goalSessions / whole },
    { origin: 'upkeep', share: upkeep / whole },
    { origin: 'added', share: added / whole },
  ]
}

export function weekBarLabel(counts: WeekCounts): string {
  const count = total(counts)
  return `About ${count} ${count === 1 ? 'thing' : 'things'}, against a typical week of ${TYPICAL_WEEK}`
}

export function dayBarLabel(counts: DayCounts, cap: number): string {
  return `${total(counts)} of ${cap} for a day`
}

function total({ goalSessions, upkeep, added }: DayCounts): number {
  return goalSessions + upkeep + added
}

// "Nov 9–15", or "Nov 30–Dec 6" when the week crosses into a new month, with the year as
// dateRange gives it. From Monday, or from the first of its leftover days after a mid-week
// wrap-up (spec 118).
export function weekRange(weekOf: string, today: string, firstDay = weekOf): string {
  return dateRange(firstDay, toLocalDay(addDays(fromLocalDay(weekOf), 6)), today)
}

// Today, then the rest of the week, leftover days included. Past days aren't offered. A leftover
// day is dated, as its weekday comes round again.
export function pickableDays(weekOf: string, today: string, firstDay = weekOf): PickableDay[] {
  return daysFrom(firstDay, weekOf)
    .filter((date) => date >= today)
    .map((date) => ({
      date,
      label:
        date === today
          ? 'Today'
          : date < weekOf
            ? dateLabel(date, today, 'long')
            : fromLocalDay(date).toLocaleDateString('en-US', { weekday: 'long' }),
    }))
}

// Monday, or the first of its leftover days after a mid-week wrap-up (spec 118).
export function firstDayOf(plan: Pick<Week, 'week' | 'days'>): string {
  const first = plan.days[0]?.day
  return first !== undefined && first < plan.week ? first : plan.week
}

// Monday to Sunday, or from the first of its leftover days.
function datesOf(plan: Pick<Week, 'week' | 'days'>): string[] {
  return daysFrom(firstDayOf(plan), plan.week)
}

// From the first day through the week's Sunday.
function daysFrom(firstDay: string, weekOf: string): string[] {
  const sunday = toLocalDay(addDays(fromLocalDay(weekOf), 6))
  const days: string[] = []
  for (let day = fromLocalDay(firstDay); toLocalDay(day) <= sunday; day = addDays(day, 1)) days.push(toLocalDay(day))
  return days
}

// "Mon"; a leftover day before the week's Monday is dated, as its weekday comes round again.
function weekdayOf(date: string, weekOf: string): string {
  const day = fromLocalDay(date)
  const weekday = day.toLocaleDateString('en-US', { weekday: 'short' })
  return date < weekOf ? `${weekday} ${day.getDate()}` : weekday
}

// On the day, or there when its week ended (a past week's rolled-over and lapsed rows).
function wasOnDay(task: Task, date: string): boolean {
  return task.weekOutcome !== null ? task.plannedDay === date : isOnDay(task, date)
}

function isPlannedOnOrAfter(task: Task, today: string): boolean {
  return isPlanned(task) && task.plannedDay !== null && task.plannedDay >= today
}

function summaryTitle(task: Task): string {
  return task.timeOfDay ? `${task.title} ${timeLabel(task.timeOfDay)}` : task.title
}

// What the wrap-up sheet says (d5): how the week went, then what closing it does to what's
// still open, as the API says in `atClose` (the phone doesn't work this out). Drawn from the week
// as it is, queued ticks included, so a task done since the read neither carries over nor lapses.
export function wrapUpLines(plan: Week): string[] {
  const kept = plan.tasks.filter((task) => task.state !== 'dropped')
  if (kept.length === 0) return ['Nothing to carry over.']
  const open = kept.filter((task) => task.state === 'open')
  const carries = open.filter((task) => task.atClose === 'carriesOver').length
  const lapses = open.filter((task) => task.atClose === 'ends').length
  const done = kept.filter(isDone).length
  const what = [
    carries > 0 &&
      (carries === 1 ? "1 unfinished thing moves to next week's bank." : `${carries} unfinished things move to next week's bank.`),
    lapses > 0 &&
      (lapses === 1
        ? '1 session or recurring task just lapses; next week has its own.'
        : `${lapses} sessions and recurring tasks just lapse; next week has its own.`),
  ].filter((part) => part !== false)
  return [
    `${done} of ${kept.length} done this week.`,
    what.length > 0 ? what.join(' ') : 'Everything is done. Nothing to carry over.',
  ]
}
