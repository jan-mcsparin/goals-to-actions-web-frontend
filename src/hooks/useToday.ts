// The phone's date, kept current: read again when the app comes back to the front, and once a
// minute while it's on screen, so an app left open overnight shows the new day as Today (#8).
// The same date sets nothing, so nothing re-renders until the day changes.
import { useEffect, useState } from 'react'
import { toLocalDay } from '../api/dates.ts'

const CHECK_EVERY_MS = 60_000

export function useToday(): string {
  const [today, setToday] = useState(() => toLocalDay(new Date()))

  useEffect(() => {
    const refresh = () => setToday(toLocalDay(new Date()))
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', refresh)
    const timer = setInterval(refresh, CHECK_EVERY_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', refresh)
      clearInterval(timer)
    }
  }, [])

  return today
}
