// What Coming up shows (spec 083): each week's markers and its dated things by day, and Today's
// "Coming up:" line. The API decides what's listed and counted (ADR-008); this only words it.
import { addDays, fromLocalDay, toLocalDay } from '../api/dates.ts'
import type { ComingUpWeek, Task } from '../api/types.ts'
import { timeLabel } from './today.ts'

export type ComingUpRow = {
  key: string
  kind: 'task' | 'checkIn' | 'deadline'
  title: string
  detail?: string
  // A task opens its day; a check-in or deadline opens its goal.
  opens: { day: string } | { goalId: string }
}

export type ComingUpDay = {
  date: string
  label: string // "Wed 25"
  rows: ComingUpRow[]
}

// How many weeks start open; the rest wait to be tapped.
const OPEN_AT_FIRST = 2
// Within this many days, a weekday alone can't be mistaken for another.
const WEEKDAY_ALONE = 6

// "1 check-in · 2 deadlines", or nothing when the week has neither.
export function markerLine({ checkIns, deadlines }: ComingUpWeek): string | undefined {
  const parts = [
    checkIns.length > 0 && plural(checkIns.length, 'check-in'),
    deadlines.length > 0 && plural(deadlines.length, 'deadline'),
  ].filter((part): part is string => Boolean(part))
  return parts.length ? parts.join(' · ') : undefined
}

// The week's tasks, check-ins and deadlines, merged by day, in that order within a day.
export function comingUpDays(week: ComingUpWeek, oneOffGoalIds: string[]): ComingUpDay[] {
  const dated: { date: string; row: ComingUpRow }[] = [
    ...week.tasks.flatMap((task) => {
      const date = dayOf(task)
      return date ? [{ date, row: taskRow(task, date, oneOffGoalIds) }] : []
    }),
    ...week.checkIns.map((checkIn) => ({
      date: checkIn.day,
      row: {
        key: `checkIn-${checkIn.milestoneId}`,
        kind: 'checkIn' as const,
        title: `Check in: ${checkIn.goalLabel}`,
        detail: `Milestone ${checkIn.position} of ${checkIn.of} · opens the goal`,
        opens: { goalId: checkIn.goalId },
      },
    })),
    ...week.deadlines.map((deadline) => ({
      date: deadline.day,
      row: {
        key: `deadline-${deadline.goalId}`,
        kind: 'deadline' as const,
        title: `Deadline: ${deadline.goalLabel}`,
        detail: 'Opens the goal',
        opens: { goalId: deadline.goalId },
      },
    })),
  ]
  const dates = [...new Set(dated.map(({ date }) => date))].sort()
  return dates.map((date) => ({
    date,
    label: `${weekdayOf(date)} ${fromLocalDay(date).getDate()}`,
    rows: dated.filter((entry) => entry.date === date).map(({ row }) => row),
  }))
}

export function initiallyOpen(index: number): boolean {
  return index < OPEN_AT_FIRST
}

// "Coming up: Haircut · Wed at 4:30 p.m.", or nothing once its day has come. A stored week
// from before the API sent nextUp has none.
export function nextUpLine(nextUp: Task | null | undefined, today: string): string | undefined {
  const day = nextUp && dayOf(nextUp)
  if (!nextUp || !day || day <= today) return undefined
  const nearby = day <= toLocalDay(addDays(fromLocalDay(today), WEEKDAY_ALONE))
  const when = nearby
    ? weekdayOf(day)
    : fromLocalDay(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  const time = nextUp.timeOfDay ? ` ${timeLabel(nextUp.timeOfDay)}` : ''
  return `Coming up: ${nextUp.title} · ${isDue(nextUp) ? 'due ' : ''}${when}${time}`
}

// Its planned day, or else its due date.
function dayOf(task: Task): string | null {
  return task.plannedDay ?? task.dueDate
}

function isDue(task: Task): boolean {
  return task.plannedDay === null
}

function taskRow(task: Task, date: string, oneOffGoalIds: string[]): ComingUpRow {
  return { key: `task-${task.id}`, kind: 'task', title: task.title, detail: taskDetail(task, oneOffGoalIds), opens: { day: date } }
}

// Step first, then time, then "Due" (decision 4).
function taskDetail(task: Task, oneOffGoalIds: string[]): string | undefined {
  const time = task.timeOfDay && timeLabel(task.timeOfDay)
  if (task.goalId && task.goalLabel && oneOffGoalIds.includes(task.goalId)) {
    return [`Step · ${task.goalLabel}`, time].filter(Boolean).join(' · ')
  }
  if (time) return time
  return isDue(task) ? 'Due' : undefined
}

function weekdayOf(day: string): string {
  return fromLocalDay(day).toLocaleDateString('en-US', { weekday: 'short' })
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}
