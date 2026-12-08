// The plan as screens show it (ADR-010): the weeks the phone stored, shown at
// once, then the fresh read, which is stored in turn; with the queue's changes
// replayed on top. Only open weeks are stored, and the stored weeks are never edited. Reads again on the data
// revision and once the queue has emptied; a read settles the confirmed changes
// it includes. A failed read keeps what's shown, and says so only when nothing
// is: a week on screen, as offline from the phone, is the answer (ADR-004).
import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { SignedOutError } from '../api/errors.ts'
import { onEmptied, settle } from '../api/queue.ts'
import type { Week } from '../api/types.ts'
import { replay } from '../domain/replay.ts'
import { planStore } from '../storage/planStore.ts'
import { useDataRevision } from './dataRevision.ts'
import { useQueue } from './useQueue.ts'

// Which weeks a screen shows: what the phone has of them, and how to read them
// fresh. Must be stable (useMemo or a module constant), like useLoaded's `load`.
export type WeeksRead = {
  stored: () => Promise<Week[]>
  fresh: () => Promise<Week[]>
}

export type StoredWeeks = {
  // Replayed: what the screen shows.
  weeks?: Week[]
  message?: string
  setMessage: Dispatch<SetStateAction<string | undefined>>
  // Weeks the server sent back from a write (wrap-up): shown and stored.
  keep: (weeks: Week[]) => void
  // A week the server sent back from a write (planning next week), shown and stored beside the
  // others.
  add: (week: Week) => void
  // Read again, after a write that isn't queued (Still matter?).
  reload: () => void
}

type FromServer = { read: WeeksRead; weeks: Week[] }

export function useStoredWeeks(read: WeeksRead, loadFailed: string): StoredWeeks {
  const [server, setServer] = useState<FromServer>()
  const [message, setMessage] = useState<string>()
  const [emptied, setEmptied] = useState(0)
  const [asked, setAsked] = useState(0)
  const revision = useDataRevision()
  const { changes } = useQueue()

  useEffect(() => onEmptied(() => setEmptied((count) => count + 1)), [])

  useEffect(() => {
    let current = true
    read
      .stored()
      .then((stored) => {
        const weeks = stored.filter(isOpen)
        if (!current || weeks.length === 0) return
        setServer((shown) => (shown?.read === read ? shown : { read, weeks }))
      })
      .catch(() => {
        // Nothing stored to show; the fresh read will be.
      })

    const startedAt = Date.now()
    read
      .fresh()
      .then((weeks) => {
        if (!current) return
        setServer({ read, weeks })
        store(weeks)
        settle(startedAt)
        setMessage((shown) => (shown === loadFailed ? undefined : shown))
      })
      .catch((error: unknown) => {
        if (!current || error instanceof SignedOutError) return
        setMessage(loadFailed)
      })
    return () => {
      current = false
    }
  }, [read, revision, emptied, asked, loadFailed])

  const keep = useCallback(
    (weeks: Week[]) => {
      setServer({ read, weeks })
      store(weeks)
    },
    [read],
  )

  const add = useCallback(
    (week: Week) => {
      setServer((shown) =>
        shown?.read === read ? { read, weeks: [...shown.weeks.filter((each) => each.week !== week.week), week] } : shown,
      )
      store([week])
    },
    [read],
  )

  const reload = useCallback(() => setAsked((count) => count + 1), [])

  const shown = server?.read === read ? server.weeks : undefined
  return {
    weeks: shown?.map((week) => replay(week, changes)),
    message: shown && message === loadFailed ? undefined : message,
    setMessage,
    keep,
    add,
    reload,
  }
}

// Only the current week and an open next week are kept on the phone; other weeks are read
// online (ADR-010). A copy stored before weeks had a status is one of those.
function isOpen(week: Week): boolean {
  return week.status === undefined || week.status === 'open'
}

// A copy for next time; if it can't be written, the screen still has it. A week read closed
// (wrapped up, here or on another device) loses its copy, so it's never shown as current again.
function store(weeks: Week[]) {
  for (const week of weeks) {
    const kept = isOpen(week) ? planStore().weeks.put(week.week, week) : week.status === 'closed' ? planStore().weeks.delete(week.week) : undefined
    kept?.catch(() => {})
  }
}
