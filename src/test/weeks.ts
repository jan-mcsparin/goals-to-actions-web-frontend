// A week read as the API sends it: the current, open week with nothing in it, until the
// fields say otherwise.
import { setPlanNextWeek } from '../api/client.ts'
import type { Week } from '../api/types.ts'

export function aWeekRead(fields: Pick<Week, 'week'> & Partial<Week>): Week {
  return {
    isCurrent: true,
    nextWeekOpen: false,
    status: 'open',
    firstWeek: null,
    counts: { goalSessions: 0, goals: 0, upkeep: 0, added: 0 },
    tasks: [],
    goals: [],
    days: [],
    occurrences: [],
    checkIns: [],
    deadlines: [],
    quittingGoals: [],
    nextUp: null,
    plannedOn: null,
    ...fields,
  }
}

// Opens next week at 6 p.m. on Sunday in the mock, the way it opened before #118, for tests
// written around that evening. The default since #118 waits for Monday.
export async function planNextWeekOnSundayEvening(): Promise<void> {
  await setPlanNextWeek('sundayEvening')
}
