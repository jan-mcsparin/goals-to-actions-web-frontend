import { describe, expect, it } from 'vitest'
import { aTask } from '../test/tasks.ts'
import type { Task } from '../api/types.ts'
import { changesFor, draftOf, offers, stepOffer, stepWeekStatus, swapFor, type SheetContext } from './taskSheet.ts'

const WEEK = '2026-11-09'
const NEXT = '2026-11-16'
const TODAY = '2026-11-11' // a Wednesday
const open: SheetContext = { today: TODAY, weekStatus: 'open', swapSources: [] }

const session = aTask('lift', {
  title: 'Lift: deadlift day',
  goalId: 'goal-strong',
  goalLabel: 'Be strong',
  plannedDay: TODAY,
})
const bathroom = aTask('bathroom', { title: 'Clean the bathroom', recurringItemId: 'item-1', plannedDay: TODAY })
const trash = aTask('trash', { title: 'Take out the trash', recurringItemId: 'item-2', fixedDay: true, fixedSchedule: { kind: 'weekly', weekdays: ['thursday'] }, plannedDay: '2026-11-12' })
const haircut = aTask('haircut', { title: 'Haircut', plannedDay: '2026-11-13', placedByHand: true })
const bike = aTask('bike', { title: 'Fix the bike tire' })

describe('offers', () => {
  it('a goal session: links its goal, Not this time, no Delete', () => {
    const offer = offers(session, open)

    expect(offer).toMatchObject({
      heading: 'Goal session',
      from: { label: "From Be strong's weekly target", goalId: 'goal-strong' },
      editable: true,
      canTick: true,
      when: { bank: true, min: TODAY, max: '2026-11-15' },
      drop: 'Not this time',
      canDelete: false,
    })
  })

  it('a recurring task: Keep life running, or its aspiration', () => {
    expect(offers(bathroom, open).heading).toBe('Keep life running')
    const underAspiration = { ...bathroom, aspiration: { id: 'a1', name: 'Be fit', position: 1 } }
    expect(offers(underAspiration, open).heading).toBe('Be fit')
    expect(offers(bathroom, open).drop).toBe('Not this time')
  })

  it('a task you added: any day from today on, Not doing it and Delete', () => {
    expect(offers(haircut, open)).toMatchObject({
      heading: 'Added by you',
      when: { bank: true, min: TODAY, max: undefined },
      drop: 'Not doing it',
      canDelete: true,
    })
  })

  it('a task you added under a goal links the goal', () => {
    const step = { ...haircut, goalId: 'goal-fit', goalLabel: 'Be fit' }
    expect(offers(step, open).from).toEqual({ label: 'From Be fit', goalId: 'goal-fit' })
  })

  it('a fixed-day task: days of its week from today on, no bank, no swap, and the note', () => {
    const offer = offers(trash, { ...open, swapSources: [bike] })

    expect(offer).toMatchObject({
      heading: 'Keep life running · fixed day',
      when: { bank: false, min: TODAY, max: '2026-11-15' },
      swap: [],
      note: 'Moves this week only; it stays on Thursdays.',
    })
  })

  it.each([
    ['one weekday', { kind: 'weekly', weekdays: ['tuesday'] }, 'it stays on Tuesdays.'],
    ['two weekdays', { kind: 'weekly', weekdays: ['monday', 'thursday'] }, 'it stays on Mondays and Thursdays.'],
    ['three weekdays', { kind: 'weekly', weekdays: ['monday', 'wednesday', 'friday'] }, 'it stays on Mondays, Wednesdays and Fridays.'],
    ['every day', { kind: 'weekly', weekdays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] }, 'it stays every day.'],
    ['the 1st', { kind: 'monthly', dayOfMonth: 1 }, 'it stays on the 1st.'],
    ['the 22nd', { kind: 'monthly', dayOfMonth: 22 }, 'it stays on the 22nd.'],
    ['the last day', { kind: 'monthly', dayOfMonth: 31 }, 'it stays on the last day.'],
  ] as const)("a fixed-day task's note names its item's days, whatever day it's on: %s", (_, fixedSchedule, words) => {
    const task = { ...trash, fixedSchedule: { ...fixedSchedule } as Task['fixedSchedule'] }
    expect(offers(task, open).note).toBe(`Moves this week only; ${words}`)
  })

  it("a fixed-day task moved within its week still names its item's days", () => {
    expect(offers({ ...trash, placedByHand: true }, open).note).toBe('Moves this week only; it stays on Thursdays.')
  })

  it('a fixed-day task from a week kept before its days were sent says its usual day', () => {
    expect(offers({ ...trash, fixedSchedule: undefined }, open).note).toBe('Moves this week only; it stays on its usual day.')
  })

  it.each([
    ['a past day', { ...haircut, plannedDay: '2026-11-10' }, open],
    ['a closed week', { ...haircut, plannedDay: '2026-11-09' }, { ...open, weekStatus: 'closed' as const }],
  ])('%s: tick only, with the note', (_, task, context) => {
    expect(offers(task, context)).toMatchObject({
      editable: false,
      canTick: true,
      when: null,
      swap: [],
      drop: null,
      canDelete: false,
      note: 'This day has passed. Tick it off if you did it.',
    })
  })

  it("a week wrapped up early: today's and later days aren't past, and later days can't be ticked", () => {
    const closed = { ...open, weekStatus: 'closed' as const }
    const saturday = offers({ ...haircut, plannedDay: '2026-11-14' }, closed)
    const today = offers({ ...haircut, plannedDay: TODAY }, closed)

    expect(saturday).toMatchObject({ editable: false, canTick: false, when: null })
    expect(saturday.note).toBeUndefined()
    expect(today).toMatchObject({ editable: false, canTick: true })
    expect(today.note).toBeUndefined()
  })

  it("a day that hasn't come can't be ticked", () => {
    expect(offers(haircut, open).canTick).toBe(false)
    expect(offers(bike, open).canTick).toBe(true)
  })

  it("a week that hasn't opened: a day only, Not doing it and Delete; no swap, no tick", () => {
    const pinned = { ...haircut, week: '2026-11-23', plannedDay: '2026-11-25' }

    expect(offers(pinned, { ...open, weekStatus: 'notOpen', swapSources: [bike] })).toMatchObject({
      editable: true,
      canTick: false,
      when: { bank: false, min: TODAY, max: undefined },
      swap: [],
      drop: 'Not doing it',
      canDelete: true,
    })
  })

  it('swap: for a task on today or later with something to draw from; never one in the bank', () => {
    expect(offers(session, { ...open, swapSources: [bike] }).swap).toEqual([bike])
    expect(offers(session, open).swap).toEqual([])
    expect(offers(bike, { ...open, swapSources: [haircut] }).swap).toEqual([])
  })

  it('a done task: tick to undo, nothing else', () => {
    const done = { ...haircut, plannedDay: TODAY, state: 'done' as const }
    expect(offers(done, open)).toMatchObject({ editable: false, canTick: true, when: null, drop: null, canDelete: false })
  })
})

describe('after a Thursday wrap-up (spec 118)', () => {
  const THURSDAY = '2026-11-12'
  const after: SheetContext = { today: THURSDAY, weekStatus: 'open', swapSources: [], thisWeek: NEXT }

  it("ticks a task in the new week's bank: its week has started", () => {
    expect(offers(aTask('call', { week: NEXT }), after).canTick).toBe(true)
  })

  it('lets a goal session of the new week go on today or a leftover day', () => {
    const lift = aTask('lift', { week: NEXT, goalId: 'goal-strong', goalLabel: 'Be strong', plannedDay: '2026-11-17' })

    expect(offers(lift, after).when).toMatchObject({ min: THURSDAY, max: '2026-11-22' })
  })

  it('moves a task to a leftover day within the new week, carrying nothing', () => {
    const call = aTask('call', { week: NEXT, plannedDay: '2026-11-17', placedByHand: true })

    const { changes } = changesFor(call, { ...draftOf(call), when: 'day', day: '2026-11-14' }, THURSDAY, NEXT)

    expect(changes).toEqual([{ kind: 'place', taskId: 'call', week: NEXT, day: '2026-11-14' }])
  })
})

describe('changesFor', () => {
  it('sends nothing when nothing changed', () => {
    expect(changesFor(haircut, draftOf(haircut), TODAY)).toEqual({ changes: [], message: undefined })
  })

  it('an edit alone: Saved.', () => {
    const draft = { ...draftOf(haircut), title: 'Haircut at Ray’s', timeOfDay: { kind: 'at' as const, time: '16:30' } }

    expect(changesFor(haircut, draft, TODAY)).toEqual({
      changes: [
        { kind: 'edit', taskId: 'haircut', edit: { title: 'Haircut at Ray’s', dueDate: null, timeOfDay: { kind: 'at', time: '16:30' } } },
      ],
      message: 'Saved.',
    })
  })

  it('an edit, then a move to another day', () => {
    const draft = { ...draftOf(session), title: 'Lift', day: '2026-11-13' }

    expect(changesFor(session, draft, TODAY)).toEqual({
      changes: [
        { kind: 'edit', taskId: 'lift', edit: { title: 'Lift', dueDate: null, timeOfDay: null } },
        { kind: 'place', taskId: 'lift', week: WEEK, day: '2026-11-13' },
      ],
      message: 'Moved to Fri, Nov 13.',
      day: '2026-11-13',
    })
  })

  it('a move to a day in another week carries the task', () => {
    const draft = { ...draftOf(haircut), day: '2026-11-25' }

    expect(changesFor(haircut, draft, TODAY).changes).toEqual([
      { kind: 'place', taskId: 'haircut', week: WEEK, day: '2026-11-25', task: haircut },
    ])
  })

  it("to the bank: in this week's, or next week's", () => {
    expect(changesFor(haircut, { ...draftOf(haircut), when: 'bank' }, TODAY)).toEqual({
      changes: [{ kind: 'toBank', taskId: 'haircut', week: WEEK }],
      message: "In this week's bank.",
    })
    const next = { ...haircut, week: NEXT, plannedDay: '2026-11-17' }
    expect(changesFor(next, { ...draftOf(next), when: 'bank' }, TODAY).message).toBe("In next week's bank.")
  })

  it("once this week is wrapped up early, next week is this week's", () => {
    const next = { ...haircut, week: NEXT, plannedDay: '2026-11-17' }
    expect(changesFor(next, { ...draftOf(next), when: 'bank' }, TODAY, NEXT).message).toBe("In this week's bank.")
  })

  it('a rename and a move to another week carry the new name', () => {
    const draft = { ...draftOf(haircut), title: 'Fold laundry', day: '2026-11-25' }

    expect(changesFor(haircut, draft, TODAY).changes[1]).toEqual({
      kind: 'place',
      taskId: 'haircut',
      week: WEEK,
      day: '2026-11-25',
      task: { ...haircut, title: 'Fold laundry' },
    })
  })

  it('a bank task onto a day', () => {
    expect(changesFor(bike, { ...draftOf(bike), when: 'day', day: TODAY }, TODAY).changes).toEqual([
      { kind: 'place', taskId: 'bike', week: WEEK, day: TODAY },
    ])
  })

  it('a blank name keeps the old one', () => {
    expect(changesFor(haircut, { ...draftOf(haircut), title: '  ' }, TODAY).changes).toEqual([])
  })
})

describe('swapFor', () => {
  it('within a week', () => {
    expect(swapFor(session, bike, TODAY)).toEqual({
      change: { kind: 'swap', taskId: 'lift', week: WEEK, bankTaskId: 'bike', day: TODAY },
      message: 'Swapped: Fix the bike tire is on Wed, Nov 11.',
      day: TODAY,
    })
  })

  it("from next week, with a task in this week's bank: names its week and carries it", () => {
    const tuesday = { ...haircut, week: NEXT, plannedDay: '2026-11-17' }

    expect(swapFor(tuesday, bike, TODAY).change).toEqual({
      kind: 'swap',
      taskId: 'haircut',
      week: NEXT,
      bankTaskId: 'bike',
      day: '2026-11-17',
      bankWeek: WEEK,
      bankTask: bike,
    })
  })
})

describe("a one-off goal's step, on its goal's page (spec 113)", () => {
  const place = { place: 4, of: 5 }
  const onPage: SheetContext = { ...open, step: place, swapSources: [bike] }
  const step = (fields: Parameters<typeof aTask>[1] = {}) =>
    aTask('passes', { title: 'Buy lift passes', goalId: 'goal-trip', goalLabel: 'Plan the ski trip', origin: 'byHand', ...fields })
  const onADay = step({ plannedDay: '2026-11-13', placedByHand: true })
  const inBank = step({ dueDate: '2026-11-20' })
  const waiting = step({ week: null })

  it('heads it Step 4 of 5, offers Later and Order, and leaves out the goal link and Swap', () => {
    const offer = offers(onADay, onPage)

    expect(offer).toMatchObject({
      heading: 'Step 4 of 5',
      when: { bank: true, later: true, min: TODAY },
      swap: [],
      drop: 'Not doing it',
      canDelete: true,
      order: place,
    })
    expect(offer.from).toBeUndefined()
  })

  it("offers no Later for a step on a day in a week that hasn't opened", () => {
    const nextWeek = step({ week: NEXT, plannedDay: '2026-11-17', placedByHand: true })

    expect(offers(nextWeek, { ...onPage, weekStatus: 'notOpen' }).when).toMatchObject({ bank: false, later: false })
  })

  it('a waiting step can be ticked and starts on Later', () => {
    expect(offers(waiting, onPage).canTick).toBe(true)
    expect(draftOf(waiting).when).toBe('later')
    expect(draftOf(inBank).when).toBe('bank')
  })

  it('a done step: tick to undo, no When', () => {
    const offer = offers(step({ state: 'done', plannedDay: '2026-11-10' }), onPage)

    expect(offer).toMatchObject({ editable: false, when: null })
  })

  it('opened from Today, a step is a task you added: its goal, Swap, no Later or Order', () => {
    const offer = offers(onADay, { ...open, swapSources: [bike] })

    expect(offer).toMatchObject({ heading: 'Added by you', from: { goalId: 'goal-trip' }, when: { later: false }, swap: [bike] })
    expect(offer.order).toBeUndefined()
  })

  it('Later from a day: Saved for later', () => {
    expect(changesFor(onADay, { ...draftOf(onADay), when: 'later' }, TODAY)).toEqual({
      changes: [{ kind: 'later', taskId: 'passes' }],
      message: 'Saved for later.',
    })
  })

  it('Later from the bank clears the due date first', () => {
    expect(changesFor(inBank, { ...draftOf(inBank), when: 'later' }, TODAY).changes).toEqual([
      { kind: 'edit', taskId: 'passes', edit: { title: 'Buy lift passes', dueDate: null, timeOfDay: null } },
      { kind: 'later', taskId: 'passes' },
    ])
  })

  it("from Later to this week's bank or a day, carrying the step", () => {
    expect(changesFor(waiting, { ...draftOf(waiting), when: 'bank' }, TODAY)).toEqual({
      changes: [{ kind: 'toBank', taskId: 'passes', week: WEEK, task: waiting }],
      message: "In this week's bank.",
    })
    expect(changesFor(waiting, { ...draftOf(waiting), when: 'day', day: '2026-11-19' }, TODAY)).toEqual({
      changes: [{ kind: 'place', taskId: 'passes', week: WEEK, day: '2026-11-19', task: waiting }],
      message: 'Set for Thu, Nov 19.',
      day: '2026-11-19',
    })
  })

  it('a dated step already waiting keeps its due date when renamed', () => {
    const datedWaiting = step({ week: null, dueDate: '2026-12-04' })

    expect(changesFor(datedWaiting, { ...draftOf(datedWaiting), title: 'Buy passes' }, TODAY).changes).toEqual([
      { kind: 'edit', taskId: 'passes', edit: { title: 'Buy passes', dueDate: '2026-12-04', timeOfDay: null } },
    ])
  })

  it("on an active goal's page, Order for a done step and one left on a past day; none on a paused goal's", () => {
    const done = step({ state: 'done', plannedDay: '2026-11-10' })
    const leftBehind = step({ plannedDay: '2026-11-10', placedByHand: true })

    expect(stepOffer(done, onPage, true).order).toEqual(place)
    expect(stepOffer(leftBehind, onPage, true)).toMatchObject({ editable: false, order: place })
    expect(stepOffer(onADay, onPage, false).order).toBeUndefined()
  })

  it('staying on Later sends nothing, or the rename alone', () => {
    expect(changesFor(waiting, draftOf(waiting), TODAY).changes).toEqual([])
    expect(changesFor(waiting, { ...draftOf(waiting), title: 'Buy passes' }, TODAY)).toMatchObject({
      changes: [{ kind: 'edit' }],
      message: 'Saved.',
    })
  })

  it("a step's week: waiting or this week is open; next week once it's open", () => {
    expect(stepWeekStatus(waiting, WEEK, false)).toBe('open')
    expect(stepWeekStatus(inBank, WEEK, false)).toBe('open')
    expect(stepWeekStatus(step({ week: NEXT }), WEEK, false)).toBe('notOpen')
    expect(stepWeekStatus(step({ week: NEXT }), WEEK, true)).toBe('open')
    expect(stepWeekStatus(step({ week: '2026-11-23' }), WEEK, true)).toBe('notOpen')
  })
})
