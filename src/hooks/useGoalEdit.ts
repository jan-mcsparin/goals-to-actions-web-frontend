// Edit goal (#114): what the sheet starts from, the aspirations it offers
// (loaded on each opening, as the Add sheet does) and the save. The save is
// useGoal's: it waits for the server, then reads the goal again. A save that
// fails, or can't go while another is on its way, says so in the sheet, which
// stays open with what was typed.
import { useState } from 'react'
import { getChoices, updateGoal } from '../api/client.ts'
import type { Aspiration, GoalDetail, GoalType } from '../api/types.ts'
import type { Choice } from '../domain/add.ts'
import { deadlineMin, editChoices, editDraft, toGoalEdit, type GoalEditDraft } from '../domain/goalEdit.ts'
import { SAVE_FAILED } from './useSavesOnTheirWay.ts'

const ASPIRATIONS_FAILED = "Couldn't load your aspirations. Try again in a moment."

// Everything the sheet shows, once the goal has loaded.
export type GoalEditSheet = {
  type: GoalType
  initial: GoalEditDraft
  deadlineMin: string
  aspirations: Choice[]
  aspirationsMessage?: string
  message?: string
}

export type UseGoalEdit = {
  editGoal?: GoalEditSheet
  // Call as the sheet opens: reads the aspirations afresh and forgets the last failure.
  openEditGoal: () => void
  // Whether it saved: the sheet closes only then.
  saveGoalEdit: (draft: GoalEditDraft) => Promise<boolean>
}

type UseGoalEditOptions = {
  goalId: string
  detail?: GoalDetail
  saveThenReload: (save: () => Promise<unknown>, failed: () => void) => Promise<boolean>
}

export function useGoalEdit({ goalId, detail, saveThenReload }: UseGoalEditOptions): UseGoalEdit {
  const [aspirations, setAspirations] = useState<Aspiration[]>()
  const [choicesFailed, setChoicesFailed] = useState(false)
  const [message, setMessage] = useState<string>()

  function openEditGoal() {
    setMessage(undefined)
    setChoicesFailed(false)
    getChoices()
      .then((choices) => setAspirations(choices.aspirations))
      .catch(() => setChoicesFailed(true))
  }

  async function saveGoalEdit(draft: GoalEditDraft): Promise<boolean> {
    setMessage(undefined)
    const saved = await saveThenReload(
      () => updateGoal(goalId, toGoalEdit(draft)),
      () => {},
    )
    if (!saved) setMessage(SAVE_FAILED)
    return saved
  }

  const editGoal = detail && {
    type: detail.goal.type,
    initial: editDraft(detail.goal),
    deadlineMin: deadlineMin(detail.goal, detail.milestones),
    aspirations: editChoices(aspirations, detail.aspiration ?? null),
    ...(choicesFailed && { aspirationsMessage: ASPIRATIONS_FAILED }),
    ...(message && { message }),
  }
  return { editGoal, openEditGoal, saveGoalEdit }
}
