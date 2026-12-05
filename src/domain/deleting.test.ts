import { describe, expect, it } from 'vitest'
import {
  DELETE_FAILED,
  deleteAspirationLine,
  deleteGoalLine,
  deleteMilestoneLine,
  deleteRecurringLine,
  deleteTaskLine,
  dropTaskLine,
} from './deleting.ts'

describe('what each delete asks', () => {
  it('names the task and says it goes as if never made', () => {
    expect(deleteTaskLine('Pay rent')).toBe('Delete “Pay rent”? It goes as if it was never made.')
  })

  it('says a milestone or a step takes its check-ins', () => {
    expect(deleteMilestoneLine()).toBe('Delete this milestone? Its check-ins go with it.')
  })

  it('says only a goal has no undo', () => {
    expect(deleteGoalLine('Be strong')).toBe(
      "Delete “Be strong”? Its tasks, milestones and check-ins go with it. There's no undo.",
    )
  })

  it("says an aspiration's goals and items stay", () => {
    expect(deleteAspirationLine('Be fit')).toBe('Delete “Be fit”? Its goals and recurring items stay, with no aspiration.')
  })

  it("says a recurring item's done tasks stay in history", () => {
    expect(deleteRecurringLine('Laundry')).toBe(
      'Delete “Laundry”? Its open tasks go with it; the ones done stay in your history.',
    )
  })

  it('has one failure message', () => {
    expect(DELETE_FAILED).toBe("Couldn't delete that. Try again.")
  })
})

describe('what Not this time and Not doing it ask', () => {
  it('names the task and says nothing counts against you, never worded like Delete', () => {
    expect(dropTaskLine('Dentist cleaning', 'Not doing it')).toBe('Not doing “Dentist cleaning”? It stays in your history, and nothing counts against you.')
    expect(dropTaskLine('Lift', 'Not this time')).toBe('Not this time for “Lift”? It stays in your history, and nothing counts against you.')
  })
})
