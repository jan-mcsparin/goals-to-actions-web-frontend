// The start step for Today and Week (#116), from the Aspirations tab's read and its kept
// response, so it shows from the phone at once. A failed read shows no card and says nothing:
// the screen's own read speaks for it.
import { getAspirations } from '../api/client.ts'
import { startStep, type StartStep } from '../domain/startStep.ts'
import { useLoaded } from './useLoaded.ts'

// App passes its revision (it provides it, so can't read it).
export function useStartStep(revision?: number): StartStep | undefined {
  const { data } = useLoaded('aspirations', getAspirations, '', revision)
  return data && startStep(data)
}
