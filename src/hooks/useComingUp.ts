// Coming up, ready to render (spec 083): the next 12 weeks, read each time the page opens, and
// again after something is added (the data revision), never stored (ADR-010); and which of them
// are open. A later read that fails keeps what's shown. Wording comes from domain/comingUp.ts.
import { useEffect, useMemo, useState } from 'react'
import { getComingUp } from '../api/client.ts'
import type { ComingUpRead, WeekCounts } from '../api/types.ts'
import { comingUpDays, initiallyOpen, markerLine, type ComingUpDay } from '../domain/comingUp.ts'
import { weekRange } from '../domain/week.ts'
import { useDataRevision } from './dataRevision.ts'

const OFFLINE = "Coming up needs a connection. It'll show once you're back online."

export type ComingUpWeekView = {
  week: string
  range: string // "Nov 30–Dec 6"
  marker?: string // "1 check-in · 2 deadlines"
  counts: WeekCounts
  isOpen: boolean
  days: ComingUpDay[]
}

export type UseComingUp = {
  // Left out while it loads, and when it couldn't.
  weeks?: ComingUpWeekView[]
  failed?: string
  toggle: (week: string) => void
}

export function useComingUp(today: string): UseComingUp {
  const [read, setRead] = useState<ComingUpRead>()
  const [failed, setFailed] = useState<string>()
  // The weeks tapped open or closed, against how they start.
  const [toggled, setToggled] = useState<Set<string>>(() => new Set())
  const revision = useDataRevision()

  useEffect(() => {
    let current = true
    getComingUp().then(
      (answer) => {
        if (!current) return
        setRead(answer)
        setFailed(undefined)
      },
      () => current && setFailed(OFFLINE),
    )
    return () => {
      current = false
    }
  }, [revision])

  const weeks = useMemo(
    () =>
      read?.weeks.map((week, index) => ({
        week: week.week,
        range: weekRange(week.week, today),
        marker: markerLine(week),
        counts: week.counts,
        isOpen: initiallyOpen(index) !== toggled.has(week.week),
        days: comingUpDays(week, read.oneOffGoalIds),
      })),
    [read, toggled, today],
  )

  function toggle(week: string) {
    setToggled((before) => {
      const after = new Set(before)
      if (!after.delete(week)) after.add(week)
      return after
    })
  }

  return { weeks, failed: weeks ? undefined : failed, toggle }
}
