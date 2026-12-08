// What Edit goal shows and sends: the goal as the person typed it, the
// aspirations it can go under, and the fields its type has. The type itself
// never changes (#114).
import type { Aspiration, AspirationRef, Goal, GoalDetail, GoalEdit, GoalType } from '../api/types.ts'
import { aspirationChoices, type Choice } from './add.ts'
import { goalTypeCopy } from './goalTypes.ts'

export type GoalEditDraft = {
  label: string
  measurableLine: string
  aspirationId: string // '' for none
  baseline: string
  deadline: string // '' for none
}

export function editDraft({ label, measurableLine, aspirationId, baseline, deadline }: Goal): GoalEditDraft {
  return { label, measurableLine, aspirationId: aspirationId ?? '', baseline: baseline ?? '', deadline: deadline ?? '' }
}

// The goal as the person typed it, sent whole on an edit (the API's GoalEdit).
export function goalEdit({ label, measurableLine, baseline, aspirationId, deadline }: Goal): GoalEdit {
  return { label, measurableLine, baseline, aspirationId, deadline }
}

// Active aspirations in priority order. A goal can stay under its retired
// aspiration but not move under another, so only its own retired one is kept.
// Before the list loads (or if it can't), only the goal's own is offered.
export function editChoices(aspirations: Aspiration[] | undefined, current: AspirationRef | null): Choice[] {
  if (!aspirations) return current ? [{ id: current.id, label: current.name }] : []
  const choices = aspirationChoices(aspirations)
  if (current && !choices.some((choice) => choice.id === current.id)) {
    choices.push({ id: current.id, label: `${current.name} (retired)` })
  }
  return choices
}

// Where you started has the type's example of where you are now; a one-off has neither.
export type EditFields = { lineLabel: string; baseline: boolean; baselineExample?: string }

export function editFields(type: GoalType): EditFields {
  const { lineLabel, nowLabel, examples } = goalTypeCopy(type)
  return { lineLabel, baseline: nowLabel !== undefined, ...(examples.now && { baselineExample: examples.now }) }
}

export function typeLine(type: GoalType): string {
  return `${goalTypeCopy(type).label} goal. To change the type, end this goal and start a new one; its history stays.`
}

export function canSaveEdit(draft: GoalEditDraft): boolean {
  return draft.label.trim() !== '' && draft.measurableLine.trim() !== ''
}

// The API refuses a deadline before the start or before a milestone's date.
export function deadlineMin(goal: Goal, milestones: GoalDetail['milestones']): string {
  return milestones.reduce(
    (latest, { targetDate }) => (targetDate && targetDate > latest ? targetDate : latest),
    goal.startDate,
  )
}

export function toGoalEdit(draft: GoalEditDraft): GoalEdit {
  return {
    label: draft.label.trim(),
    measurableLine: draft.measurableLine.trim(),
    aspirationId: draft.aspirationId || null,
    baseline: draft.baseline.trim() || null,
    deadline: draft.deadline || null,
  }
}
