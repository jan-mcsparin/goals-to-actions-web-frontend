// How a recurring item's schedule reads, in one place: "Every Tuesday", "Every Monday and
// Thursday", "Monthly on the 1st", "3 times a week". The API sends only the fields.
import type { Schedule } from '../api/types.ts'

type WeeklySchedule = Extract<Schedule, { kind: 'weekly' }>
export type Weekday = WeeklySchedule['weekdays'][number]

// The 31st is the last day of every month: a shorter month has it on its last day.
export const LAST_DAY = 31

export function repeatText(schedule: Schedule): string {
  switch (schedule.kind) {
    case 'weekly': {
      const weekdays = weekdaysOf(schedule)
      return weekdays.length === 7 ? 'Every day' : `Every ${listed(weekdays.map(weekdayName))}`
    }
    case 'monthly':
      return schedule.dayOfMonth === LAST_DAY ? 'Monthly on the last day' : `Monthly on the ${ordinal(schedule.dayOfMonth)}`
    case 'flexible':
      if (schedule.period === 'twoWeeks') return 'Every two weeks'
      if (schedule.period === 'month') return 'Once a month'
      return schedule.times === 1 ? 'Once a week' : `${schedule.times} times a week`
  }
}

// When a fixed-day item comes back, for its task's sheet: "on Mondays and Thursdays", "every
// day", "on the 1st", "on the last day".
export function fixedDaysText(schedule: Exclude<Schedule, { kind: 'flexible' }>): string {
  if (schedule.kind === 'monthly') {
    return schedule.dayOfMonth === LAST_DAY ? 'on the last day' : `on the ${ordinal(schedule.dayOfMonth)}`
  }
  const weekdays = weekdaysOf(schedule)
  return weekdays.length === 7 ? 'every day' : `on ${listed(weekdays.map((weekday) => `${weekdayName(weekday)}s`))}`
}

// A fixed-day item happens on its day; a flexible one fits wherever there's room.
export function isFixedDay(schedule: Schedule): boolean {
  return schedule.kind !== 'flexible'
}

// A response kept on the phone from before several weekdays has one `weekday`. Read here
// until that release is out (API #75, decision 4), then drop it.
export function weekdaysOf(schedule: WeeklySchedule): Weekday[] {
  const old = schedule as WeeklySchedule & { weekday?: Weekday }
  return schedule.weekdays ?? (old.weekday ? [old.weekday] : [])
}

// "Monday", "Monday and Thursday", "Monday, Wednesday and Friday".
function listed(names: string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export function weekdayName(weekday: Weekday): string {
  return weekday[0].toUpperCase() + weekday.slice(1)
}

export function ordinal(day: number): string {
  const teens = day % 100 >= 11 && day % 100 <= 13
  const suffix = teens ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] ?? 'th')
  return `${day}${suffix}`
}
