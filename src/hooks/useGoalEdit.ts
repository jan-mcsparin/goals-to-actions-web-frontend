// Edit goal (spec 114): what the sheet starts from, the aspirations it offers
// (loaded on each opening, as the Add sheet does) and the save. The save is
// useGoal's: it waits for the server, then reads the goal again.
import { useState } from 'react'
import { getChoices, updateGoal } from '../api/client.ts'
import type { Aspiration, GoalDetail } from '../api/types.ts'
import type { Choice } from '../domain/add.ts'
import { deadlineMin, editChoices, editDraft, toGoalEdit, type GoalEditDraft } from '../domain/goalEdit.ts'

const ASPIRATIONS_FAILED = "Couldn't load your aspirations. Try again in a moment."

export type UseGoalEdit = {
  editDraft?: GoalEditDraft
  editDeadlineMin?: string
  editChoices: Choice[]
  editChoicesMessage?: string
  // Call as the sheet opens: reads the aspirations afresh.
  loadEditChoices: () => void
  edit: (draft: GoalEditDraft) => Promise<void>
}

type UseGoalEditOptions = {
  goalId: string
  detail?: GoalDetail
  saveThenReload: (save: () => Promise<unknown>) => Promise<void>
}

export function useGoalEdit({ goalId, detail, saveThenReload }: UseGoalEditOptions): UseGoalEdit {
  const [aspirations, setAspirations] = useState<Aspiration[]>()
  const [choicesFailed, setChoicesFailed] = useState(false)

  function loadEditChoices() {
    setChoicesFailed(false)
    getChoices()
      .then((choices) => setAspirations(choices.aspirations))
      .catch(() => setChoicesFailed(true))
  }

  return {
    editDraft: detail && editDraft(detail.goal),
    editDeadlineMin: detail && deadlineMin(detail.goal, detail.milestones),
    editChoices: editChoices(aspirations, detail?.aspiration ?? null),
    editChoicesMessage: choicesFailed ? ASPIRATIONS_FAILED : undefined,
    loadEditChoices,
    edit: (draft) => saveThenReload(() => updateGoal(goalId, toGoalEdit(draft))),
  }
}
