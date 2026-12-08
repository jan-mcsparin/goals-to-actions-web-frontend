// The current week and next week as the phone last stored them: the phone's own
// week, or the one after once that has been wrapped up early (whose own copy is then gone or
// no longer current); next week once open.
import { mondayOfDay, toLocalDay, weekAfter } from '../api/dates.ts'
import type { Week } from '../api/types.ts'
import { planStore } from './planStore.ts'

export async function storedCurrentAndNext(now = new Date()): Promise<Week[]> {
  const phonesWeek = mondayOfDay(toLocalDay(now))
  const [own, after] = await Promise.all([planStore().weeks.get(phonesWeek), planStore().weeks.get(weekAfter(phonesWeek))])
  // Stored as current, the week after has taken over: the phone's own copy, if any, is older.
  const current = after?.isCurrent ? after : own
  if (!current) return []
  const next = current.nextWeekOpen ? await planStore().weeks.get(weekAfter(current.week)) : undefined
  return next ? [current, next] : [current]
}

// Once next week is planned, the stored current week says so too, so a cold start finds next
// week's copy even if the read after planning never came back.
export async function markNextWeekOpen(current: string): Promise<void> {
  const week = await planStore().weeks.get(current)
  if (week && !week.nextWeekOpen) await planStore().weeks.put(current, { ...week, nextWeekOpen: true })
}
