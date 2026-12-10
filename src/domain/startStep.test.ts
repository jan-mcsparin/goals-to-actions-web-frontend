import { describe, expect, it } from 'vitest'
import type { Aspiration, RecurringItem } from '../api/types.ts'
import { GOAL_DEFAULTS, listed } from '../test/goals.ts'
import { somethingRecurring, startStep } from './startStep.ts'

function aspiration(id: string, position: number | null, extra: Partial<Aspiration> = {}): Aspiration {
  return { id, name: `Be ${id}`, why: null, position, status: 'active', createdAt: '2026-10-01T09:00:00Z', retiredOn: null, ...extra }
}

function goals(aspirationId: string | null, status: 'active' | 'reached' = 'active') {
  return listed([{ ...GOAL_DEFAULTS, id: 'g', label: 'G', measurableLine: 'G', startDate: '2026-10-05', type: 'building', aspirationId, status }])
}

describe('startStep', () => {
  it('asks for a first aspiration when there is none', () => {
    expect(startStep({ aspirations: [], goals: [] })).toMatchObject({
      kind: 'aspiration',
      title: 'Start with what matters to you',
      action: 'Name your first aspiration',
    })
  })

  it('still asks for an aspiration when there are goals but no aspiration', () => {
    expect(startStep({ aspirations: [], goals: goals(null) })?.kind).toBe('aspiration')
  })

  it('asks for a goal for the first active aspiration while there is no goal at all', () => {
    const aspirations = [aspiration('calm', 2), aspiration('gone', 1, { status: 'retired' }), aspiration('fit', 1)]

    expect(startStep({ aspirations, goals: [] })).toEqual({
      kind: 'goal',
      aspirationId: 'fit',
      title: 'Next: a goal for Be fit',
      text: 'A goal is something you can measure on the way there. Its weekly target is what fills your days.',
      action: 'Add a goal',
    })
  })

  it('says nothing once any goal exists, whatever its state or aspiration', () => {
    expect(startStep({ aspirations: [aspiration('fit', 1)], goals: goals(null) })).toBeUndefined()
    expect(startStep({ aspirations: [aspiration('fit', 1)], goals: goals('fit', 'reached') })).toBeUndefined()
  })

  it('says nothing to someone with only retired aspirations', () => {
    expect(startStep({ aspirations: [aspiration('gone', 1, { status: 'retired' })], goals: [] })).toBeUndefined()
  })
})

describe('somethingRecurring (#147)', () => {
  const building = goals(null)
  const paused = building.map((goal) => ({ ...goal, status: 'paused' as const }))
  const oneOff = building.map((goal) => ({ ...goal, type: 'oneOff' as const }))
  const item = (active: boolean) => ({ id: 'r', title: 'Laundry', active }) as unknown as RecurringItem

  it('counts an active building goal or a recurring item that is on', () => {
    expect(somethingRecurring({ goals: building, recurringItems: [] })).toBe(true)
    expect(somethingRecurring({ goals: [], recurringItems: [item(true)] })).toBe(true)
  })

  it('counts nothing from a paused goal, a one-off goal or an item turned off', () => {
    expect(somethingRecurring({ goals: [...paused, ...oneOff], recurringItems: [item(false)] })).toBe(false)
  })
})
