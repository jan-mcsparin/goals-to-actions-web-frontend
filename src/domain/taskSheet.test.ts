import { describe, expect, it } from 'vitest'
import { aTask } from '../test/tasks.ts'
import { changesFor, draftOf, offers, swapFor, type SheetContext } from './taskSheet.ts'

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
const trash = aTask('trash', { title: 'Take out the trash', recurringItemId: 'item-2', fixedDay: true, plannedDay: '2026-11-12' })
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

  it('a fixed-day task already moved says its usual day', () => {
    expect(offers({ ...trash, placedByHand: true }, open).note).toBe('Moves this week only; it stays on its usual day.')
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
