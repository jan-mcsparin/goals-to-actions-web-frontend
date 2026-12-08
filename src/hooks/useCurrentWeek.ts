// The current week as Week counts it (after a wrap-up, the one after the phone's, whose days
// start at the wrap-up day), and whether next week is open, from the stored weeks; the phone's
// week until they're read. Read when a screen opens and when the day changes, not again: a page
// left open when next week opens says it isn't until it's opened again. The API still decides;
// this only shapes what a screen offers.
import { useEffect, useState } from 'react'
import { mondayOfDay } from '../api/dates.ts'
import type { Week } from '../api/types.ts'
import { storedCurrentAndNext } from '../storage/currentWeek.ts'

export type CurrentWeek = { thisWeek: string; nextWeekOpen: boolean; current?: Week }

export function useCurrentWeek(today: string): CurrentWeek {
  const [weeks, setWeeks] = useState<CurrentWeek>({ thisWeek: mondayOfDay(today), nextWeekOpen: false })
  useEffect(() => {
    let live = true
    storedCurrentAndNext()
      .then(([current]) => {
        if (live && current) setWeeks({ thisWeek: current.week, nextWeekOpen: current.nextWeekOpen, current })
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [today])
  return weeks
}
