// The milestone sheet (spec 115): what it starts from and the save. The save is useGoal's: it
// waits for the server, then reads the goal again, since only the server knows the new order.
// A new milestone's id is made when the sheet opens, so a Save tried again after a failed move
// repeats the same add (the API keeps one) and sends the move anew. A save that fails says so
// in the sheet, which stays open with what was typed; the page is read again, so a half-done
// save (added but not moved) shows as it is.
import { useState } from 'react'
import { addMilestone, reorderMilestones, updateMilestone } from '../api/client.ts'
import { newDeviceId } from '../api/ids.ts'
import type { GoalDetail, Milestone } from '../api/types.ts'
import { parsedMilestone, type MilestoneDraft } from '../domain/goalDetail.ts'
import { milestoneSheet, orderAfter, type MilestoneSheetView } from '../domain/milestoneSheet.ts'
import { SAVE_FAILED } from './useSavesOnTheirWay.ts'

const NEW_DRAFT: MilestoneDraft = { measurableLine: '', targetDate: '' }

// Everything the sheet shows, once the goal has loaded and a milestone is open.
export type MilestoneSheetState = {
  view: MilestoneSheetView
  milestones: Milestone[]
  milestoneId: string
  isNew: boolean
  initial: MilestoneDraft
  // What Check in opens, on Next only.
  checkInTarget?: { milestoneId: string; measurableLine: string }
  message?: string
}

export type UseMilestoneSheet = {
  milestoneSheet?: MilestoneSheetState
  // A milestone on the page, or none for + Add milestone. Forgets the last failure.
  openMilestone: (milestoneId?: string) => void
  // Whether it saved: the sheet closes only then. The place is where Order put an undated one.
  saveMilestone: (draft: MilestoneDraft, place: number | undefined) => Promise<boolean>
}

type UseMilestoneSheetOptions = {
  goalId: string
  detail?: GoalDetail
  saveThenReload: (save: () => Promise<unknown>, failed: () => void) => Promise<boolean>
  reload: () => void
}

export function useMilestoneSheet({ goalId, detail, saveThenReload, reload }: UseMilestoneSheetOptions): UseMilestoneSheet {
  const [opened, setOpened] = useState<{ milestoneId: string; isNew: boolean }>()
  const [message, setMessage] = useState<string>()

  function openMilestone(milestoneId?: string) {
    setMessage(undefined)
    setOpened(milestoneId ? { milestoneId, isNew: false } : { milestoneId: newDeviceId(), isNew: true })
  }

  async function saveMilestone(draft: MilestoneDraft, place: number | undefined): Promise<boolean> {
    const milestone = detail && parsedMilestone(draft, detail.goal)
    if (!opened || !detail || !milestone) return false
    const { milestoneId, isNew } = opened
    const order = place === undefined ? undefined : orderAfter(detail.milestones, milestoneId, place)
    setMessage(undefined)
    const saved = await saveThenReload(
      async () => {
        if (isNew) await addMilestone(goalId, milestoneId, milestone)
        else await updateMilestone(milestoneId, { measurableLine: milestone.measurableLine, targetDate: milestone.targetDate ?? null })
        if (order) await reorderMilestones(goalId, order)
      },
      reload,
    )
    if (!saved) setMessage(SAVE_FAILED)
    return saved
  }

  const sheet = detail && opened && sheetState(detail, opened.milestoneId, opened.isNew, message)
  return { ...(sheet && { milestoneSheet: sheet }), openMilestone, saveMilestone }
}

// A new milestone stays new while its sheet is open, even once a failed move has left it on the page.
function sheetState(detail: GoalDetail, milestoneId: string, isNew: boolean, message: string | undefined): MilestoneSheetState | undefined {
  const milestone = detail.milestones.find((row) => row.id === milestoneId)
  if (!isNew && !milestone) return undefined
  const view = milestoneSheet(detail, isNew ? undefined : milestoneId)
  return {
    view,
    milestones: detail.milestones,
    milestoneId,
    isNew,
    initial: isNew || !milestone ? NEW_DRAFT : { measurableLine: milestone.measurableLine, targetDate: milestone.targetDate ?? '' },
    ...(view.checkIn && milestone && { checkInTarget: { milestoneId, measurableLine: milestone.measurableLine } }),
    ...(message && { message }),
  }
}
