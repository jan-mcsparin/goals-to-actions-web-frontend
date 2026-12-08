// A one-off goal's steps on its goal's page (specs 031, 113): ticked, saved from the task sheet
// and added through the queue (ADR-010), so they show at once; Not doing it and Delete asked once
// and sent; Order sent at once, as it isn't queued, and shown as the server answers.
import { useRef, useState } from 'react'
import { deleteTask, dropTask, reorderSteps } from '../api/client.ts'
import { newDeviceId } from '../api/ids.ts'
import { enqueue } from '../api/queue.ts'
import type { GoalDetail, Task } from '../api/types.ts'
import { stepChanges, taskReady, type TaskDraft } from '../domain/add.ts'
import { REMOVE_FAILED } from '../domain/deleting.ts'
import type { Change } from '../domain/replay.ts'
import { reordered, stepPlace } from '../domain/steps.ts'
import { changesFor, stepOffer, stepWeekStatus, type Draft, type SheetChange, type SheetOffer } from '../domain/taskSheet.ts'
import { checkOffAt } from '../domain/tasks.ts'
import type { CurrentWeek } from './useCurrentWeek.ts'
import { useDelete, type UseDelete } from './useDelete.ts'

export const REORDER_OFFLINE = "Can't reorder offline. Try again when you're back online."
export const REORDER_FAILED = "Couldn't move that. Try again."
export const REORDER_WAITING = 'Your new step is still saving. Try again in a moment.'

export type UseSteps = {
  checkOffStep: (stepId: string) => void
  uncheckStep: (stepId: string) => void
  // Add step's Save: queued where the draft says, shown at once (spec 113).
  addStep: (draft: TaskDraft) => void
  // The step and what its sheet offers; none once it's gone.
  sheetFor: (stepId: string) => { step: Task; offer: SheetOffer } | undefined
  // The sheet's Save: queued, then a toast saying where it went.
  save: (step: Task, draft: Draft) => void
  // Order ↑ ↓: sent at once; the line says why it didn't move.
  reorder: (stepId: string, direction: 'up' | 'down') => Promise<void>
  orderMessage?: string
  clearOrderMessage: () => void
  // Not doing it: asked once, then sent; the goal is read again once it's gone.
  droppingStep: UseDelete<Task>
  // A step made by mistake, by id: asked once, then sent; the goal is read again once it's gone.
  deletingStep: UseDelete<string>
}

type StepsDeps = {
  goalId: string
  // The page as shown: the last read with the queue's changes over it.
  detail?: GoalDetail
  // The last read alone: the steps the server knows.
  saved?: GoalDetail
  today: string
  // The current week, as the page last read it from the stored weeks.
  weeks: CurrentWeek
  reload: () => Promise<void>
  setDetail: (detail: GoalDetail) => void
  setMessage: (message: string | undefined) => void
  // The day a message names, for tapping it open (L6).
  nameDay: (message: string, day: string) => void
}

export function useSteps({ goalId, detail, saved, today, weeks, reload, setDetail, setMessage, nameDay }: StepsDeps): UseSteps {
  const [orderMessage, setOrderMessage] = useState<string>()
  const droppingStep = useDelete<Task>({ send: (step) => dropTask(step.id), done: reload, failed: setMessage, failure: REMOVE_FAILED })
  const deletingStep = useDelete<string>({ send: deleteTask, done: reload, failed: setMessage })
  const steps = detail?.steps ?? []
  // A second ↑ or ↓ while one is on its way would be worked out from the old order.
  const reordering = useRef(false)

  function send(change: SheetChange) {
    void enqueue({ ...change, id: newDeviceId() } as Change)
  }

  function checkOffStep(stepId: string) {
    setMessage(undefined)
    send({ kind: 'checkOff', taskId: stepId, checkOff: checkOffAt(new Date()) })
  }

  function uncheckStep(stepId: string) {
    setMessage(undefined)
    send({ kind: 'uncheck', taskId: stepId })
  }

  function addStep(draft: TaskDraft) {
    if (!taskReady(draft) || !detail) return
    setMessage(undefined)
    const ids = { taskId: newDeviceId(), goalId, goalLabel: detail.goal.label }
    for (const change of stepChanges({ ...draft, title: draft.title.trim() }, ids, weeks.current, today)) send(change)
  }

  function sheetFor(stepId: string) {
    const step = steps.find((candidate) => candidate.id === stepId)
    const place = stepPlace(steps, stepId)
    if (!step || !place || !detail) return undefined
    const weekStatus = stepWeekStatus(step, weeks.thisWeek, weeks.nextWeekOpen)
    const offer = stepOffer(
      step,
      { today, weekStatus, swapSources: [], step: place, thisWeek: weeks.thisWeek },
      detail.goal.status === 'active',
    )
    return { step, offer }
  }

  function save(step: Task, draft: Draft) {
    const { changes, message, day } = changesFor(step, draft, today, weeks.thisWeek)
    for (const change of changes) send(change)
    setMessage(message)
    if (message && day) nameDay(message, day)
  }

  async function reorder(stepId: string, direction: 'up' | 'down') {
    const ids = reordered(steps, stepId, direction)
    if (!ids || reordering.current) return
    // A step added here and not yet sent isn't the server's yet, so its list wouldn't match (a 409).
    if (!sameSteps(ids, saved?.steps ?? [])) {
      setOrderMessage(REORDER_WAITING)
      return
    }
    reordering.current = true
    setOrderMessage(undefined)
    try {
      setDetail(await reorderSteps(goalId, ids))
    } catch {
      setOrderMessage(navigator.onLine === false ? REORDER_OFFLINE : REORDER_FAILED)
    } finally {
      reordering.current = false
    }
  }

  return {
    checkOffStep,
    uncheckStep,
    addStep,
    sheetFor,
    save,
    reorder,
    orderMessage,
    clearOrderMessage: () => setOrderMessage(undefined),
    droppingStep,
    deletingStep,
  }
}

function sameSteps(ids: string[], steps: Task[]): boolean {
  const known = new Set(steps.map((step) => step.id))
  return ids.length === known.size && ids.every((id) => known.has(id))
}
