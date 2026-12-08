import { describe, expect, it } from 'vitest'
import type { Aspiration, Goal, GoalDetail } from '../api/types.ts'
import { GOAL_DEFAULTS } from '../test/goals.ts'
import { canSaveEdit, deadlineMin, editChoices, editDraft, editFields, goalEdit, toGoalEdit, typeLine } from './goalEdit.ts'

function goal(extra: Partial<Goal> = {}): Goal {
  return {
    ...GOAL_DEFAULTS,
    id: 'goal-strong',
    type: 'building',
    label: 'Be strong',
    measurableLine: 'Bench 175, squat 350, deadlift 400',
    status: 'active',
    startDate: '2026-10-05',
    ...extra,
  } as Goal
}

function aspiration(id: string, name: string, position: number | null, status: 'active' | 'retired' = 'active'): Aspiration {
  return { id, name, position, status, why: null, retiredOn: null, createdAt: '2026-10-01T09:00:00Z' } as Aspiration
}

function milestones(...dates: (string | null)[]): GoalDetail['milestones'] {
  return dates.map((targetDate, index) => ({ id: `m${index}`, targetDate })) as GoalDetail['milestones']
}

describe('editDraft', () => {
  it('starts from the goal as typed, with blanks for what it lacks', () => {
    expect(editDraft(goal())).toEqual({
      label: 'Be strong',
      measurableLine: 'Bench 175, squat 350, deadlift 400',
      aspirationId: '',
      baseline: '',
      deadline: '',
    })
    expect(
      editDraft(goal({ aspirationId: 'asp-fit', baseline: 'Bench 145', deadline: '2027-03-01' })),
    ).toMatchObject({ aspirationId: 'asp-fit', baseline: 'Bench 145', deadline: '2027-03-01' })
  })
})

describe('goalEdit', () => {
  it('is the goal as typed, sent whole', () => {
    expect(goalEdit(goal({ aspirationId: 'asp-fit', baseline: 'Bench 145' }))).toEqual({
      label: 'Be strong',
      measurableLine: 'Bench 175, squat 350, deadlift 400',
      baseline: 'Bench 145',
      aspirationId: 'asp-fit',
      deadline: null,
    })
  })
})

describe('editChoices', () => {
  const fit = aspiration('asp-fit', 'Be fit', 1)
  const calm = aspiration('asp-calm', 'Be calm', 0)
  const old = aspiration('asp-old', 'Learn piano', null, 'retired')

  it('offers the active aspirations in priority order', () => {
    expect(editChoices([fit, calm, old], null)).toEqual([
      { id: 'asp-calm', label: 'Be calm' },
      { id: 'asp-fit', label: 'Be fit' },
    ])
  })

  it('keeps the goal’s retired aspiration, so it can stay there', () => {
    expect(editChoices([fit, old], { id: 'asp-old', name: 'Learn piano' })).toEqual([
      { id: 'asp-fit', label: 'Be fit' },
      { id: 'asp-old', label: 'Learn piano (retired)' },
    ])
  })

  it('offers only the goal’s own aspiration while the list can’t load', () => {
    expect(editChoices(undefined, { id: 'asp-fit', name: 'Be fit' })).toEqual([{ id: 'asp-fit', label: 'Be fit' }])
    expect(editChoices(undefined, null)).toEqual([])
  })
})

describe('editFields and typeLine', () => {
  it('asks a one-off goal Done when, and not where it started; the others get their type’s example', () => {
    expect(editFields('oneOff')).toEqual({ lineLabel: 'Done when', baseline: false })
    expect(editFields('building')).toEqual({ lineLabel: 'How you’ll know you’ve got there', baseline: true, baselineExample: '10k in 58 minutes' })
    expect(editFields('quitting')).toEqual({ lineLabel: 'How you’ll know you’ve got there', baseline: true, baselineExample: 'Most nights' })
  })

  it('says the type can’t change', () => {
    expect(typeLine('building')).toBe('Building goal. To change the type, end this goal and start a new one; its history stays.')
    expect(typeLine('oneOff')).toMatch(/^One-off goal\./)
    expect(typeLine('quitting')).toMatch(/^Quitting goal\./)
  })
})

describe('canSaveEdit', () => {
  it('needs a name and a line', () => {
    const draft = editDraft(goal())
    expect(canSaveEdit(draft)).toBe(true)
    expect(canSaveEdit({ ...draft, label: '  ' })).toBe(false)
    expect(canSaveEdit({ ...draft, measurableLine: '' })).toBe(false)
  })
})

describe('deadlineMin', () => {
  it('is the start date with no dated milestone', () => {
    expect(deadlineMin(goal(), [])).toBe('2026-10-05')
    expect(deadlineMin(goal(), milestones(null))).toBe('2026-10-05')
  })

  it('is the latest milestone date after the start', () => {
    expect(deadlineMin(goal(), milestones('2026-11-09', null, '2027-01-04', '2026-12-07'))).toBe('2027-01-04')
  })
})

describe('toGoalEdit', () => {
  it('trims, and sends blanks as none', () => {
    expect(
      toGoalEdit({ label: ' Be strong ', measurableLine: 'Bench 175 ', aspirationId: '', baseline: '  ', deadline: '' }),
    ).toEqual({ label: 'Be strong', measurableLine: 'Bench 175', aspirationId: null, baseline: null, deadline: null })
    expect(
      toGoalEdit({ label: 'Be strong', measurableLine: 'Bench 175', aspirationId: 'asp-fit', baseline: 'Bench 145', deadline: '2027-03-01' }),
    ).toEqual({ label: 'Be strong', measurableLine: 'Bench 175', aspirationId: 'asp-fit', baseline: 'Bench 145', deadline: '2027-03-01' })
  })
})
