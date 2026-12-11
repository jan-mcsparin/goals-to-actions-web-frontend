// Settings, ready to render, and the changes it allows: intensity, and when next week is planned
// if the person hasn't (spec 118). Loads through the API client. A new choice shows at once; if a
// save fails, that choice goes back to the last one the API had, and settings are read again
// once the saves on their way are done (useSavesOnTheirWay). Going back first
// matters offline, where that read fails and would leave the guess showing. Export isn't built yet and says so, once settings have loaded, so
// it never takes the place of a load failure.
import { useRef } from 'react'
import { getSettings, setIntensity, setPlanNextWeek } from '../api/client.ts'
import type { Intensity, PlanNextWeek, Settings } from '../api/types.ts'
import { useLoaded } from './useLoaded.ts'
import { useSavesOnTheirWay } from './useSavesOnTheirWay.ts'

const LOAD_FAILED = "Couldn't load settings. Try again in a moment."
const EXPORT_LATER = 'Coming later.'

export type UseSettings = {
  // Intensity and Export wait for this; the fixed rows don't.
  loaded: boolean
  intensity?: Intensity
  planNextWeek?: PlanNextWeek
  message?: string
  // Lets the message go once it has gone from the screen, so the same text set
  // again shows again.
  clearMessage: () => void
  chooseIntensity: (intensity: Intensity) => void
  choosePlanNextWeek: (choice: PlanNextWeek) => void
  exportData: () => void
}

export function useSettings(): UseSettings {
  const {
    data: settings,
    setData: setSettings,
    message,
    setMessage,
    reload,
    reading,
  } = useLoaded('settings', getSettings, LOAD_FAILED)
  const track = useSavesOnTheirWay(reload, setMessage, reading)
  // The settings the API last had, as far as the phone knows, while choices are on their way.
  const confirmed = useRef<Settings>(undefined)
  const onTheirWay = useRef(0)

  function show(change: Partial<Settings>) {
    setSettings((before) => before && { ...before, ...change })
  }

  // Shown at once and sent; a failure puts back what the API last had for that one setting.
  function choose<K extends keyof Settings>(key: K, value: Settings[K], send: (value: Settings[K]) => Promise<Settings>) {
    if (!settings) return
    if (onTheirWay.current === 0) confirmed.current = settings
    onTheirWay.current += 1
    show({ [key]: value })
    const save = send(value).then(
      (saved) => {
        if (confirmed.current) confirmed.current = { ...confirmed.current, [key]: value }
        return saved
      },
      (error: unknown) => {
        if (confirmed.current) show({ [key]: confirmed.current[key] })
        throw error
      },
    )
    track(save.finally(() => (onTheirWay.current -= 1)))
  }

  function exportData() {
    if (!settings) return
    setMessage(EXPORT_LATER)
  }

  return {
    loaded: settings !== undefined,
    intensity: settings?.intensity,
    planNextWeek: settings?.planNextWeek,
    message,
    clearMessage: () => setMessage(undefined),
    chooseIntensity: (intensity) => choose('intensity', intensity, setIntensity),
    choosePlanNextWeek: (choice) => choose('planNextWeek', choice, setPlanNextWeek),
    exportData,
  }
}
