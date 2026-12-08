// The Aspirations tab, ready to render. Loads through the API client; the
// grouping and counting come from domain/aspirations.ts.
import { getAspirations } from '../api/client.ts'
import { aspirationsView, type AspirationsView } from '../domain/aspirations.ts'
import { startStep, type StartStep } from '../domain/startStep.ts'
import { useLoaded } from './useLoaded.ts'

const LOAD_FAILED = "Couldn't load your aspirations. Try again in a moment."

export type UseAspirations = {
  view?: AspirationsView
  // A new account's first step (#116), in place of an empty tab.
  start?: StartStep
  message?: string
  // Lets the message go once it has gone from the screen, so the same text set
  // again shows again.
  clearMessage: () => void
}

export function useAspirations(today: string): UseAspirations {
  const { data: overview, message, setMessage } = useLoaded('aspirations', getAspirations, LOAD_FAILED)

  return {
    view: overview && aspirationsView(overview, today),
    ...(overview && { start: startStep(overview) }),
    message,
    clearMessage: () => setMessage(undefined),
  }
}
