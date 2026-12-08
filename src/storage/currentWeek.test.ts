import { beforeEach, describe, expect, it } from 'vitest'
import { aWeekRead } from '../test/weeks.ts'
import { markNextWeekOpen, storedCurrentAndNext } from './currentWeek.ts'
import { planStore, resetPlanStore } from './planStore.ts'

const THIS_WEEK = '2026-11-09'
const NEXT_WEEK = '2026-11-16'
const THURSDAY = new Date(2026, 10, 12, 9, 0)

beforeEach(() => {
  resetPlanStore()
})

describe('storedCurrentAndNext', () => {
  it("is the phone's week, with next week once it's open", async () => {
    await planStore().weeks.put(THIS_WEEK, aWeekRead({ week: THIS_WEEK, nextWeekOpen: true }))
    await planStore().weeks.put(NEXT_WEEK, aWeekRead({ week: NEXT_WEEK, isCurrent: false, nextWeekOpen: true }))

    expect((await storedCurrentAndNext(THURSDAY)).map((week) => week.week)).toEqual([THIS_WEEK, NEXT_WEEK])
  })

  // Wrapped up on another device: this phone's copy of its own week still says current.
  it('is the week after once that is stored as current, whatever the copy of its own week says', async () => {
    await planStore().weeks.put(THIS_WEEK, aWeekRead({ week: THIS_WEEK, nextWeekOpen: true }))
    await planStore().weeks.put(NEXT_WEEK, aWeekRead({ week: NEXT_WEEK, isCurrent: true }))

    expect((await storedCurrentAndNext(THURSDAY)).map((week) => week.week)).toEqual([NEXT_WEEK])
  })

  it('is the week after once the copy of its own week is gone', async () => {
    await planStore().weeks.put(NEXT_WEEK, aWeekRead({ week: NEXT_WEEK, isCurrent: true }))

    expect((await storedCurrentAndNext(THURSDAY)).map((week) => week.week)).toEqual([NEXT_WEEK])
  })

  it('is nothing with nothing stored', async () => {
    expect(await storedCurrentAndNext(THURSDAY)).toEqual([])
  })
})

describe('markNextWeekOpen', () => {
  // Planned, but the read after failed: next week is still found on the next cold start.
  it("marks the stored current week as having next week open, so next week's copy is found", async () => {
    await planStore().weeks.put(THIS_WEEK, aWeekRead({ week: THIS_WEEK, nextWeekOpen: false }))
    await planStore().weeks.put(NEXT_WEEK, aWeekRead({ week: NEXT_WEEK, isCurrent: false, nextWeekOpen: true }))

    await markNextWeekOpen(THIS_WEEK)

    expect((await storedCurrentAndNext(THURSDAY)).map((week) => week.week)).toEqual([THIS_WEEK, NEXT_WEEK])
  })

  it('stores nothing when the current week was never stored', async () => {
    await markNextWeekOpen(THIS_WEEK)

    expect(await planStore().weeks.get(THIS_WEEK)).toBeUndefined()
  })
})
