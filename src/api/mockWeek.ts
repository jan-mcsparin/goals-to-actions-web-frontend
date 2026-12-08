// The mock's fullness and dated items for a week read, counted the way the API counts them
// (product rule 11): tasks by origin, never check-ins or deadlines; and, for a week that hasn't
// opened, what's known of it. Only client.ts imports this.
import { countedAs, type CountedAs } from '../domain/tasks.ts'
import { addDays, fromLocalDay, toLocalDay } from './dates.ts'
import type { MockData } from './mockData.ts'
import type { CheckInDate, DayCounts, GoalDeadline, Occurrence, Schedule, Task, WeekCounts } from './types.ts'

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

type Counted = Pick<Task, 'origin' | 'goalId' | 'aspiration'>

export function countsOf(tasks: Counted[]): WeekCounts {
  const sessions = tasks.filter((task) => task.origin === 'weeklyTarget')
  const counted = (as: CountedAs) => tasks.filter((task) => countedAs(task) === as).length
  return {
    goalSessions: counted('goalSessions'),
    goals: new Set(sessions.map((task) => task.goalId)).size,
    upkeep: counted('upkeep'),
    added: counted('added'),
  }
}

export function dayCountsOf(tasks: (Counted & Pick<Task, 'plannedDay'>)[], day: string): DayCounts {
  const { goalSessions, upkeep, added } = countsOf(tasks.filter((task) => task.plannedDay === day))
  return { goalSessions, upkeep, added }
}

// A weekly or monthly item's days in the week, if the week holds any. A monthly day past a
// month's end falls on its last day.
export function fixedDaysIn(schedule: Schedule, week: string): string[] {
  const monday = fromLocalDay(week)
  if (schedule.kind === 'weekly') return schedule.weekdays.map((weekday) => toLocalDay(addDays(monday, WEEKDAYS.indexOf(weekday))))
  if (schedule.kind === 'monthly') {
    const days = Array.from({ length: 7 }, (_, offset) => addDays(monday, offset))
    const lastOf = (day: Date) => new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate()
    const due = days.find((day) => day.getDate() === Math.min(schedule.dayOfMonth, lastOf(day)))
    return due ? [toLocalDay(due)] : []
  }
  return []
}

// Monday to Sunday, or from an earlier first day: a leftover day after a mid-week wrap-up.
export function weekDays(week: string, firstDay = week): string[] {
  const days: string[] = []
  const sunday = toLocalDay(addDays(fromLocalDay(week), 6))
  for (let day = fromLocalDay(firstDay); toLocalDay(day) <= sunday; day = addDays(day, 1)) days.push(toLocalDay(day))
  return days
}

// What opening the week would bring: each active building goal's sessions, each item that's
// on (a fixed one if it's due that week: goal work under an aspiration, upkeep under none), and
// the tasks pinned to it or due in it.
export function expectedCounts(
  store: MockData,
  week: string,
  pinned: Task[],
  sessionsOf: (goalId: string) => number,
): WeekCounts {
  const sessions = store.goals.flatMap((goal) =>
    goal.status === 'active' && goal.type === 'building' ? [sessionsOf(goal.id)] : [],
  )
  const items = store.recurringItems.filter((item) => item.active && item.startsOn <= week)
  const tasksOf = (item: (typeof items)[number]) => {
    if (item.schedule.kind !== 'flexible') return fixedDaysIn(item.schedule, week).filter((day) => item.startsOn <= day).length
    return item.schedule.period === 'week' ? item.schedule.times : 0
  }
  const itemTasks = (underAspiration: boolean) =>
    items.filter((item) => (item.aspirationId !== null) === underAspiration).reduce((sum, item) => sum + tasksOf(item), 0)
  const days = weekDays(week)
  const due = store.tasks.filter(
    (task) => task.origin === 'byHand' && task.week === null && task.dueDate !== null && days.includes(task.dueDate),
  )
  return {
    goalSessions: sessions.reduce((sum, count) => sum + count, 0) + itemTasks(true),
    goals: sessions.filter((count) => count > 0).length,
    upkeep: itemTasks(false),
    added: pinned.length + due.length,
  }
}

export function occurrencesIn(store: MockData, week: string): Occurrence[] {
  const found = store.recurringItems.flatMap((item) => {
    const days = item.active ? fixedDaysIn(item.schedule, week) : []
    return days.filter((day) => item.startsOn <= day).map((day) => ({ recurringItemId: item.id, title: item.name, day }))
  })
  return found.sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title))
}

// Dated milestones not hit yet, under active goals.
export function checkInsIn(store: MockData, week: string, firstDay = week): CheckInDate[] {
  const days = weekDays(week, firstDay)
  return store.goals.flatMap((goal) => {
    if (goal.status !== 'active') return []
    const milestones = store.milestones.filter((milestone) => milestone.goalId === goal.id)
    return milestones.flatMap((milestone, index) =>
      milestone.status !== 'hit' && milestone.targetDate && days.includes(milestone.targetDate)
        ? [{ goalId: goal.id, goalLabel: goal.label, milestoneId: milestone.id, position: index + 1, of: milestones.length + 1, day: milestone.targetDate }]
        : [],
    )
  })
}

export function deadlinesIn(store: MockData, week: string, firstDay = week): GoalDeadline[] {
  const days = weekDays(week, firstDay)
  return store.goals.flatMap((goal) =>
    goal.status === 'active' && goal.deadline && days.includes(goal.deadline)
      ? [{ goalId: goal.id, goalLabel: goal.label, day: goal.deadline }]
      : [],
  )
}
