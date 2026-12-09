// Re-planning a week (spec 123): when Week offers it, and what the toast says. Which tasks the
// app may move mirrors the API's rule (api spec `replan`); the API does the moving.
import type { Task, Week } from '../api/types.ts'
import { addDays, fromLocalDay, toLocalDay, weekAfter } from '../api/dates.ts'

export type ReplanLink = 'thisWeek' | 'nextWeek'

// The app's own open recurring work: a goal's session or a flexible recurring task, not
// placed by hand, not on a fixed day and never carried over.
export function canMove(task: Task): boolean {
  return (
    task.origin !== 'byHand' && !task.fixedDay && !task.placedByHand && task.carriedOver === 0 && task.state === 'open'
  )
}

// "Re-plan the rest of this week" while something it can move is in the bank or on a day from
// today on; "Re-plan next week" once next week is planned and holds something it can move.
export function replanLinkFor(
  week: Pick<Week, 'week' | 'status' | 'tasks'>,
  today: string,
  thisWeek: string,
): ReplanLink | undefined {
  if (week.status !== 'open') return undefined
  const movable = week.tasks.filter(canMove)
  if (week.week === thisWeek) {
    return movable.some((task) => task.plannedDay === null || task.plannedDay >= today) ? 'thisWeek' : undefined
  }
  if (week.week === weekAfter(thisWeek)) return movable.length > 0 ? 'nextWeek' : undefined
  return undefined
}

// From tomorrow / Include today, while tomorrow is one of the week's days. On Sunday there is
// none, so re-plan takes today; on a day left over from a wrapped-up week, today isn't the
// week's to place on.
export function offersToday(today: string, week: string): boolean {
  const sunday = toLocalDay(addDays(fromLocalDay(week), 6))
  return today >= week && today < sunday
}

export function replannedLine(moved: number): string {
  if (moved === 0) return 'Nothing needed to move.'
  return `Re-planned: ${moved} ${moved === 1 ? 'task' : 'tasks'} moved. Tap to undo.`
}
