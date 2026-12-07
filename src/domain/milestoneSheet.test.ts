import { describe, expect, it } from 'vitest'
import type { GoalDetail, Milestone } from '../api/types.ts'
import { dateNote, milestoneSheet, moved, orderAfter, orderPlace } from './milestoneSheet.ts'

function milestone(id: string, status: Milestone['status'] = 'upcoming', targetDate: string | null = null): Milestone {
  return { id, position: 0, measurableLine: id, targetDate, status, result: null }
}

// Hit, not yet (Next), a dated upcoming one and two undated ones.
const MILESTONES = [
  milestone('hit', 'hit', '2026-11-02'),
  milestone('notYet', 'notYet', '2026-11-09'),
  milestone('dated', 'upcoming', '2026-11-30'),
  milestone('undated1'),
  milestone('undated2'),
]

function detail(milestones = MILESTONES, status: GoalDetail['goal']['status'] = 'active'): GoalDetail {
  return {
    goal: { status },
    milestones,
    progress: { hit: milestones.filter((row) => row.status === 'hit').length, of: milestones.length + 1 },
  } as GoalDetail
}

const ids = (milestones: { id: string }[]) => milestones.map((row) => row.id)

describe('milestoneSheet', () => {
  it('heads an existing milestone with its place on the timeline, the goal last', () => {
    expect(milestoneSheet(detail(), 'dated').heading).toBe('Milestone 3 of 6')
    expect(milestoneSheet(detail(), undefined).heading).toBe('New milestone')
  })

  it('offers Check in on Next only, with a line while it is not yet', () => {
    expect(milestoneSheet(detail(), 'notYet')).toMatchObject({
      checkIn: true,
      notYetLine: "Not yet at the last check-in. It stays Next until it's hit.",
    })
    const upcomingNext = milestoneSheet(detail([milestone('hit', 'hit'), milestone('next')]), 'next')
    expect(upcomingNext).toMatchObject({ checkIn: true })
    expect(upcomingNext.notYetLine).toBeUndefined()
    expect(milestoneSheet(detail(), 'dated').checkIn).toBe(false)
    expect(milestoneSheet(detail(), 'hit').checkIn).toBe(false)
    expect(milestoneSheet(detail(), undefined).checkIn).toBe(false)
  })

  it('offers Order on an undated upcoming milestone and a new one, never on a hit or not-yet one', () => {
    expect(milestoneSheet(detail(), 'undated1').orderable).toBe(true)
    expect(milestoneSheet(detail(), undefined).orderable).toBe(true)
    expect(milestoneSheet(detail(), 'hit').orderable).toBe(false)
    expect(milestoneSheet(detail([milestone('hit', 'hit'), milestone('notYet', 'notYet')]), 'notYet').orderable).toBe(false)
  })

  it('is read-only on a reached or ended goal: no Check in, no Order; a paused goal is still current', () => {
    for (const status of ['reached', 'ended'] as const) {
      expect(milestoneSheet(detail(MILESTONES, status), 'notYet')).toMatchObject({ readOnly: true, checkIn: false, orderable: false })
    }
    expect(milestoneSheet(detail(MILESTONES, 'paused'), 'notYet')).toMatchObject({ readOnly: false, checkIn: true })
  })
})

describe('dateNote', () => {
  it('says how a dated milestone sorts, and what an undated one does', () => {
    expect(dateNote('2026-11-30')).toBe('Milestones run in date order.')
    expect(dateNote('')).toBe('No date: choose where it sits on the timeline.')
  })
})

describe('orderPlace', () => {
  it('counts among the milestones only, with ↑ and ↓ where the milestone can go', () => {
    expect(orderPlace(MILESTONES, 'undated1')).toEqual({ index: 3, label: '4th of 5', up: true, down: true })
    expect(orderPlace(MILESTONES, 'undated2')).toEqual({ index: 4, label: '5th of 5', up: true, down: false })
  })

  it('turns ↑ off below a not-yet or hit milestone', () => {
    expect(orderPlace(MILESTONES, 'dated')).toMatchObject({ up: false })
    expect(orderPlace(MILESTONES, 'undated1', 2)).toEqual({ index: 2, label: '3rd of 5', up: false, down: true })
    expect(orderPlace([milestone('hit', 'hit'), milestone('only')], 'only')).toMatchObject({ up: false, down: false })
  })

  it('starts a new milestone last, counted with the others', () => {
    expect(orderPlace(MILESTONES, 'new-id')).toEqual({ index: 5, label: '6th of 6', up: true, down: false })
    expect(orderPlace([], 'new-id')).toEqual({ index: 0, label: '1st of 1', up: false, down: false })
  })

  it('counts a new milestone already on the page once, where the page has it', () => {
    const afterAdd = [...MILESTONES, milestone('new-id')]
    expect(orderPlace(afterAdd, 'new-id')).toEqual({ index: 5, label: '6th of 6', up: true, down: false })
  })
})

describe('moved', () => {
  it('moves the place one up or down', () => {
    expect(moved(MILESTONES, 'undated2', 4, 'up')).toBe(3)
    expect(moved(MILESTONES, 'undated1', 3, 'down')).toBe(4)
  })

  it('stays put where the arrow is off', () => {
    expect(moved(MILESTONES, 'undated1', 2, 'up')).toBe(2)
    expect(moved(MILESTONES, 'undated2', 4, 'down')).toBe(4)
  })
})

describe('orderAfter', () => {
  it('gives every id with the milestone at its new place', () => {
    expect(orderAfter(MILESTONES, 'undated2', 2)).toEqual(['hit', 'notYet', 'undated2', 'dated', 'undated1'])
  })

  it('gives nothing when it has not moved', () => {
    expect(orderAfter(MILESTONES, 'undated1', 3)).toBeUndefined()
  })

  it('places a new milestone whether or not the page has it yet, and gives nothing when it stays last', () => {
    const order = ['hit', 'notYet', 'new-id', 'dated', 'undated1', 'undated2']
    expect(orderAfter(MILESTONES, 'new-id', 2)).toEqual(order)
    expect(orderAfter([...MILESTONES, milestone('new-id')], 'new-id', 2)).toEqual(order)
    expect(orderAfter(MILESTONES, 'new-id', 5)).toBeUndefined()
    expect(ids(MILESTONES)).toEqual(['hit', 'notYet', 'dated', 'undated1', 'undated2'])
  })
})
