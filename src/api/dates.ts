// Local-calendar helpers. Never use toISOString() for a day: it's UTC and
// gives the wrong date in the evening west of Greenwich.

export function toLocalDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

// Weeks start Monday.
export function mondayOf(date: Date): Date {
  const daysSinceMonday = (date.getDay() + 6) % 7
  return addDays(date, -daysSinceMonday)
}

// The Monday of a 'YYYY-MM-DD' day, as a day.
export function mondayOfDay(day: string): string {
  return toLocalDay(mondayOf(fromLocalDay(day)))
}

// Reads 'YYYY-MM-DD' as local midnight. new Date('YYYY-MM-DD') would be UTC.
export function fromLocalDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

// The Monday a week after the given Monday.
export function weekAfter(week: string): string {
  return toLocalDay(addDays(fromLocalDay(week), 7))
}

// The week a day from today on is in: its own, or the current week when that's later, as a
// leftover day after a mid-week wrap-up is (spec 118; the API's OpenWeeks.week_for).
export function weekForDay(day: string, currentWeek: string): string {
  const own = mondayOfDay(day)
  return own > currentWeek ? own : currentWeek
}

// The week a waiting step done on a day goes in: the current week for one of its days (its
// leftover days included, from `firstDay`), else the day's own week, since a late check-off can
// be dated weeks back. Not weekForDay (the API's week_done_in).
export function weekDoneIn(day: string, currentWeek: string, firstDay: string): string {
  return day >= firstDay && day < currentWeek ? currentWeek : mondayOfDay(day)
}
