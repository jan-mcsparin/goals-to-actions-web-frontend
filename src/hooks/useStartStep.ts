// The start step for Today and Week (#116), from the Aspirations tab's read and its kept
// response, so it shows from the phone at once. A failed read shows no card and says nothing:
// the screen's own read speaks for it.
import { getAspirations } from '../api/client.ts'
import type { AspirationsOverview } from '../api/types.ts'
import { somethingRecurring, startStep, type StartStep } from '../domain/startStep.ts'
import { planStore } from '../storage/planStore.ts'
import { useLoaded } from './useLoaded.ts'

const KEY = 'aspirations'

export function useStartStep(): StartStep | undefined {
  const { data } = useLoaded(KEY, getAspirations, '')
  return data && startStep(data)
}

// Week's start line, and whether it offers next week: only once something recurring is on. Until
// the read is in, it's offered unless the start line shows, as before.
export function useWeekStart(): { start?: StartStep; offersNextWeek: boolean } {
  const { data } = useLoaded(KEY, getAspirations, '')
  const start = data && startStep(data)
  return { start, offersNextWeek: !start && (data === undefined || somethingRecurring(data)) }
}

// Whether the account is new (no aspirations), from the response kept on the phone, with no read:
// Add opens on Aspiration then (#117). Today, Week and Aspirations keep it current. With nothing
// kept, or no store, it isn't.
export async function keptNewAccount(): Promise<boolean> {
  const kept = (await planStore().responses.get(KEY).catch(() => undefined)) as AspirationsOverview | undefined
  return kept !== undefined && startStep(kept)?.kind === 'aspiration'
}
