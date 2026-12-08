// How a date reads anywhere in the app: "Dec 10", "Thu, Dec 10" or "Thursday, Dec 10", with the
// year only when it isn't today's ("Sep 15, 2025", "Sun, Jan 3, 2027").
import { fromLocalDay } from '../api/dates.ts'

export type Weekday = 'short' | 'long'

export function dateLabel(day: string, today: string, weekday?: Weekday): string {
  return fromLocalDay(day).toLocaleDateString('en-US', {
    ...(weekday && { weekday }),
    month: 'short',
    day: 'numeric',
    ...(!sameYear(day, today) && { year: 'numeric' }),
  })
}

// "Nov 9–15", "Nov 30–Dec 6"; another year's range ends with it ("Nov 9–15, 2025"), and one
// across New Year gives each end its year only when it isn't today's ("Dec 28–Jan 3, 2027").
export function dateRange(first: string, last: string, today: string): string {
  const start = fromLocalDay(first)
  const end = fromLocalDay(last)
  const oneYear = start.getFullYear() === end.getFullYear()
  const startLabel = oneYear ? start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : dateLabel(first, today)
  const endLabel =
    oneYear && start.getMonth() === end.getMonth()
      ? String(end.getDate()) + (sameYear(last, today) ? '' : `, ${end.getFullYear()}`)
      : dateLabel(last, today)
  return `${startLabel}–${endLabel}`
}

function sameYear(day: string, today: string): boolean {
  return day.slice(0, 4) === today.slice(0, 4)
}
