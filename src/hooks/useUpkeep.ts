// The Keep life running page, ready to render. Loads through the API client; the rows come
// from domain/upkeep.ts. Its to-do tasks open the task sheet (M9): ticks and saves go through
// the queue (ADR-010) and show at once, replayed over the last read, which is read again once
// the queue has sent them; Not doing it and Delete are asked once and sent, as elsewhere.
import { useEffect, useEffectEvent } from 'react'
import { deleteTask, dropTask, getUpkeep } from '../api/client.ts'
import { newDeviceId } from '../api/ids.ts'
import { enqueue, onEmptied } from '../api/queue.ts'
import type { RecurringItem, Task } from '../api/types.ts'
import { REMOVE_FAILED } from '../domain/deleting.ts'
import type { Change } from '../domain/replay.ts'
import { replayTasks } from '../domain/steps.ts'
import { changesFor, offers, stepWeekStatus, type Draft, type SheetChange, type SheetOffer } from '../domain/taskSheet.ts'
import { checkOffAt, isDone } from '../domain/tasks.ts'
import { upkeepView, type UpkeepView } from '../domain/upkeep.ts'
import { useCurrentWeek } from './useCurrentWeek.ts'
import { useDelete, type UseDelete } from './useDelete.ts'
import { useLoaded } from './useLoaded.ts'
import { useMessageDay } from './useMessageDay.ts'
import { useQueue } from './useQueue.ts'

const LOAD_FAILED = "Couldn't load this page. Try again in a moment."

export type UseUpkeep = {
  view?: UpkeepView
  message?: string
  // The day the message names, if any, for tapping it open (L6).
  messageDay?: string
  // Lets the message go once it has gone from the screen, so the same text set
  // again shows again.
  clearMessage: () => void
  // For the recurring item's edit sheet (useRecurringEdit).
  recurringItems?: RecurringItem[]
  reload: () => Promise<void>
  // A to-do task and what its sheet offers; none once it's gone.
  sheetFor: (taskId: string) => { task: Task; offer: SheetOffer } | undefined
  // The sheet's circle: checks it off, or undoes that.
  toggleDone: (task: Task) => void
  // The sheet's Save: queued, then a line saying where it went.
  save: (task: Task, draft: Draft) => void
  dropping: UseDelete<Task>
  deleting: UseDelete<Task>
}

export function useUpkeep(today: string): UseUpkeep {
  const { data: upkeep, message, setMessage, reload } = useLoaded('upkeep', getUpkeep, LOAD_FAILED)
  const weeks = useCurrentWeek(today)
  const queue = useQueue()
  const { messageDay, nameDay } = useMessageDay(message)
  const dropping = useDelete<Task>({ send: (task) => dropTask(task.id), done: reload, failed: setMessage, failure: REMOVE_FAILED })
  const deleting = useDelete<Task>({ send: (task) => deleteTask(task.id), done: reload, failed: setMessage })
  const tasks = upkeep && replayTasks(upkeep.tasks, queue.changes, null, weeks.current)

  const readAgain = useEffectEvent(() => void reload())
  useEffect(() => onEmptied(readAgain), [])

  function send(change: SheetChange) {
    void enqueue({ ...change, id: newDeviceId() } as Change)
  }

  function sheetFor(taskId: string) {
    const task = tasks?.find((candidate) => candidate.id === taskId)
    if (!task) return undefined
    const weekStatus = stepWeekStatus(task, weeks.thisWeek, weeks.nextWeekOpen)
    return { task, offer: offers(task, { today, weekStatus, swapSources: [], thisWeek: weeks.thisWeek }) }
  }

  function toggleDone(task: Task) {
    setMessage(undefined)
    send(isDone(task) ? { kind: 'uncheck', taskId: task.id } : { kind: 'checkOff', taskId: task.id, checkOff: checkOffAt(new Date()) })
  }

  function save(task: Task, draft: Draft) {
    const { changes, message: line, day } = changesFor(task, draft, today, weeks.thisWeek)
    for (const change of changes) send(change)
    setMessage(line)
    if (line && day) nameDay(line, day)
  }

  return {
    view: upkeep && tasks && upkeepView({ ...upkeep, tasks }, today, weeks.thisWeek),
    message,
    ...(messageDay && { messageDay }),
    clearMessage: () => setMessage(undefined),
    recurringItems: upkeep?.recurringItems,
    reload,
    sheetFor,
    toggleDone,
    save,
    dropping,
    deleting,
  }
}
