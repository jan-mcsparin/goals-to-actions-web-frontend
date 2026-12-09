import { describe, expect, it } from 'vitest'
import { aTask } from '../test/tasks.ts'
import { canMove, offersToday, replanLinkFor, replannedLine } from './replan.ts'

const THIS_WEEK = '2026-11-16'
const NEXT_WEEK = '2026-11-23'
const WED = '2026-11-18'

const session = (id: string, plannedDay: string | null, fields = {}) =>
  aTask(id, { goalId: 'strong', week: THIS_WEEK, plannedDay, ...fields })

describe('canMove (spec 123, as the API picks what a re-plan may move)', () => {
  it("takes the app's open sessions and flexible recurring tasks", () => {
    expect(canMove(session('a', '2026-11-20'))).toBe(true)
    expect(canMove(aTask('stretch', { recurringItemId: 'stretch', plannedDay: '2026-11-20' }))).toBe(true)
  })

  it('leaves what you placed or added, fixed days, carry-overs and what is settled', () => {
    expect(canMove(session('a', '2026-11-20', { placedByHand: true }))).toBe(false)
    expect(canMove(aTask('call', { plannedDay: '2026-11-20' }))).toBe(false)
    expect(canMove(aTask('trash', { recurringItemId: 'trash', fixedDay: true }))).toBe(false)
    expect(canMove(session('a', null, { carriedOver: 1 }))).toBe(false)
    expect(canMove(session('a', '2026-11-20', { state: 'done' }))).toBe(false)
    expect(canMove(session('a', '2026-11-20', { state: 'dropped' }))).toBe(false)
  })
})

describe('replanLinkFor', () => {
  const week = (weekOf: string, tasks: ReturnType<typeof session>[], status: 'open' | 'notOpen' | 'closed' = 'open') => ({
    week: weekOf,
    status,
    tasks,
  })

  it('offers the rest of this week while something it can move is in the bank or on a day from today on', () => {
    expect(replanLinkFor(week(THIS_WEEK, [session('a', WED)]), WED, THIS_WEEK)).toBe('thisWeek')
    expect(replanLinkFor(week(THIS_WEEK, [session('a', null)]), WED, THIS_WEEK)).toBe('thisWeek')
  })

  it('hides it when only past days, or nothing it can move, are left', () => {
    expect(replanLinkFor(week(THIS_WEEK, [session('a', '2026-11-17')]), WED, THIS_WEEK)).toBeUndefined()
    expect(replanLinkFor(week(THIS_WEEK, [session('a', '2026-11-20', { placedByHand: true })]), WED, THIS_WEEK)).toBeUndefined()
  })

  it('offers next week once it is planned, and never a week not planned, closed or later', () => {
    const next = [session('a', '2026-11-23', { week: NEXT_WEEK })]
    expect(replanLinkFor(week(NEXT_WEEK, next), WED, THIS_WEEK)).toBe('nextWeek')
    expect(replanLinkFor(week(NEXT_WEEK, next, 'notOpen'), WED, THIS_WEEK)).toBeUndefined()
    expect(replanLinkFor(week('2026-11-09', [session('a', null)], 'closed'), WED, THIS_WEEK)).toBeUndefined()
    expect(replanLinkFor(week('2026-11-30', [session('a', null)]), WED, THIS_WEEK)).toBeUndefined()
  })
})

describe('offersToday', () => {
  it('offers From tomorrow / Include today while tomorrow is in the week', () => {
    expect(offersToday(WED, THIS_WEEK)).toBe(true)
    expect(offersToday('2026-11-21', THIS_WEEK)).toBe(true)
  })

  it('offers it on a day left over from a wrapped-up week, which re-plan may use too', () => {
    expect(offersToday('2026-11-20', NEXT_WEEK)).toBe(true)
  })

  it('has no choice on Sunday', () => {
    expect(offersToday('2026-11-22', THIS_WEEK)).toBe(false)
  })
})

describe('replannedLine', () => {
  it('says how many moved, and offers undo', () => {
    expect(replannedLine(2)).toBe('Re-planned: 2 tasks moved. Tap to undo.')
    expect(replannedLine(1)).toBe('Re-planned: 1 task moved. Tap to undo.')
  })

  it('says when nothing needed to move', () => {
    expect(replannedLine(0)).toBe('Nothing needed to move.')
  })
})
