import { describe, expect, it } from 'vitest'
import type { Task, Week } from '../api/types.ts'
import { aTask } from '../test/tasks.ts'
import { predictedPlace, replay, type Change } from './replay.ts'
import { bankOf, outcomeLine } from './today.ts'
import { aWeekRead } from '../test/weeks.ts'

const WEEK = '2026-11-09'
const NEXT = '2026-11-16'
const TODAY = '2026-11-11'
const CHECK_OFF = { completedAt: '2026-11-11T16:00:00.000Z', completedOn: TODAY, valueLogged: null }

function weekOf(tasks: Task[], fields: Partial<Week> = {}): Week {
  return aWeekRead({ week: WEEK, tasks, ...fields })
}

const laundry = aTask('laundry', { plannedDay: TODAY, placedByHand: true })
const lift = aTask('lift', { plannedDay: '2026-11-12', placedByHand: true })
const ballot = aTask('ballot')

function where(week: Week): Record<string, string> {
  return Object.fromEntries(week.tasks.map((task) => [task.id, task.state === 'done' ? 'done' : (task.plannedDay ?? 'bank')]))
}

describe('replay', () => {
  it('leaves the week as it is with nothing queued, and never changes the stored one', () => {
    const stored = weekOf([laundry, ballot])
    const copy = structuredClone(stored)

    replay(stored, [{ kind: 'checkOff', id: 'c1', taskId: 'laundry', checkOff: CHECK_OFF }])

    expect(stored).toEqual(copy)
    expect(replay(stored, [])).toEqual(stored)
  })

  it('checks off and unchecks, in order', () => {
    const changes: Change[] = [
      { kind: 'checkOff', id: 'c1', taskId: 'laundry', checkOff: CHECK_OFF },
      { kind: 'uncheck', id: 'c2', taskId: 'laundry' },
      { kind: 'checkOff', id: 'c3', taskId: 'lift', checkOff: CHECK_OFF },
    ]

    const shown = replay(weekOf([laundry, lift]), changes)

    expect(where(shown)).toEqual({ laundry: TODAY, lift: 'done' })
    expect(shown.tasks[1]).toMatchObject({ completedAt: CHECK_OFF.completedAt, completedOn: TODAY })
  })

  it('places a task on a day, and sends one back to the bank', () => {
    const shown = replay(weekOf([laundry, ballot]), [
      { kind: 'place', id: 'c1', taskId: 'ballot', week: WEEK, day: '2026-11-13' },
      { kind: 'toBank', id: 'c2', taskId: 'laundry', week: WEEK },
    ])

    expect(where(shown)).toEqual({ laundry: 'bank', ballot: '2026-11-13' })
    expect(shown.tasks[1].placedByHand).toBe(true)
  })

  it('swaps, each taking the other one place in the order', () => {
    const shown = replay(weekOf([laundry, lift, ballot]), [
      { kind: 'swap', id: 'c1', taskId: 'laundry', week: WEEK, bankTaskId: 'ballot', day: TODAY },
    ])

    expect(shown.tasks.map((task) => task.id)).toEqual(['ballot', 'lift', 'laundry'])
    expect(where(shown)).toEqual({ ballot: TODAY, lift: '2026-11-12', laundry: 'bank' })
  })

  it('edits what was typed, leaving the task where it is', () => {
    const edit = { title: 'Wash the towels', dueDate: '2026-11-13', timeOfDay: { kind: 'by' as const, time: '09:00' } }

    const shown = replay(weekOf([laundry, ballot]), [{ kind: 'edit', id: 'c1', taskId: 'laundry', edit }])

    expect(shown.tasks[0]).toEqual({ ...laundry, ...edit })
    expect(shown.tasks[1]).toBe(ballot)
  })

  it("puts a waiting step sent to the bank in that week's bank, and only that week's (spec 113)", () => {
    const step = aTask('step', { week: null, plannedDay: null, goalId: 'goal-trip' })
    const change: Change = { kind: 'toBank', id: 'c1', taskId: 'step', week: WEEK, task: step }

    expect(where(replay(weekOf([laundry]), [change]))).toEqual({ laundry: TODAY, step: 'bank' })
    expect(replay(weekOf([laundry]), [change]).tasks[1].week).toBe(WEEK)
    expect(replay(aWeekRead({ week: NEXT, tasks: [] }), [change]).tasks).toEqual([])
  })

  it('takes a step sent Later out of its week', () => {
    const shown = replay(weekOf([laundry, ballot]), [{ kind: 'later', id: 'c1', taskId: 'laundry' }])

    expect(where(shown)).toEqual({ ballot: 'bank' })
  })

  describe("a swap with this week's bank, from next week (API #72)", () => {
    const tire = aTask('tire', { week: NEXT, plannedDay: '2026-11-17', placedByHand: true })
    const passes = aTask('passes', { week: WEEK, plannedDay: null })
    const change: Change = {
      kind: 'swap',
      id: 'c1',
      taskId: 'tire',
      week: NEXT,
      bankWeek: WEEK,
      bankTaskId: 'passes',
      day: '2026-11-17',
      bankTask: passes,
    }

    it("puts the bank task on next week's day, and the other in next week's bank", () => {
      const shown = replay(aWeekRead({ week: NEXT, tasks: [tire] }), [change])

      expect(shown.tasks.map((task) => [task.id, task.week, task.plannedDay])).toEqual([
        ['tire', NEXT, null],
        ['passes', NEXT, '2026-11-17'],
      ])
    })

    it("takes the bank task out of this week's bank", () => {
      expect(where(replay(weekOf([laundry, passes]), [change]))).toEqual({ laundry: TODAY })
    })
  })

  it('does nothing for a task not in the week, or a change made in another week', () => {
    const stored = weekOf([laundry, ballot])

    const shown = replay(stored, [
      { kind: 'checkOff', id: 'c1', taskId: 'gone', checkOff: CHECK_OFF },
      { kind: 'place', id: 'c2', taskId: 'ballot', week: NEXT, day: '2026-11-17' },
      { kind: 'swap', id: 'c3', taskId: 'laundry', week: WEEK, bankTaskId: 'gone', day: TODAY },
    ])

    expect(shown).toEqual(stored)
  })

  it('takes a task moved to a day in another week out of its week', () => {
    const shown = replay(weekOf([laundry, ballot]), [
      { kind: 'place', id: 'c1', taskId: 'laundry', week: WEEK, day: '2026-12-02', task: laundry },
    ])

    expect(where(shown)).toEqual({ ballot: 'bank' })
  })

  it('puts a task moved from another week on its day, when this week is the day\'s', () => {
    const next = aWeekRead({ week: NEXT, tasks: [] })
    const moved = { ...laundry, title: 'Laundry' }

    const shown = replay(next, [{ kind: 'place', id: 'c1', taskId: 'laundry', week: WEEK, day: '2026-11-17', task: moved }])

    expect(shown.tasks).toEqual([{ ...moved, week: NEXT, plannedDay: '2026-11-17', placedByHand: true }])
  })

  it("doesn't add a moved task twice, nor one queued without its task", () => {
    const next = aWeekRead({ week: NEXT, tasks: [aTask('laundry', { week: NEXT, plannedDay: '2026-11-18' })] })

    const shown = replay(next, [
      { kind: 'place', id: 'c1', taskId: 'laundry', week: WEEK, day: '2026-11-17', task: laundry },
      { kind: 'place', id: 'c2', taskId: 'lift', week: WEEK, day: '2026-11-17' },
    ])

    expect(where(shown)).toEqual({ laundry: '2026-11-18' })
  })

  it('ticks a task off late from a past day in the week it rolled into, so it leaves that bank (spec 081)', () => {
    const groceries = aTask('groceries', { week: WEEK, carriedOver: 1 })
    const lastWeeksDay = '2026-11-05'
    const late: Change = {
      kind: 'checkOff',
      id: 'c1',
      taskId: 'groceries',
      checkOff: { ...CHECK_OFF, completedOn: lastWeeksDay },
    }
    const week = replay(weekOf([groceries, ballot]), [late])

    expect(bankOf(week).map((task) => task.id)).toEqual(['ballot'])
    expect(week.tasks.find((task) => task.id === 'groceries')?.completedOn).toBe(lastWeeksDay)
    expect(bankOf(replay(weekOf([groceries, ballot]), [late, { kind: 'uncheck', id: 'c2', taskId: 'groceries' }]))).toHaveLength(2)
  })

  it("ticks a lapsed task off in a past week's read, so it reads done and its line goes", () => {
    const lapsed = aTask('lift', { state: 'lapsed', weekOutcome: 'lapsed', week: '2026-11-02', plannedDay: '2026-11-05' })
    const past = aWeekRead({ week: '2026-11-02', status: 'closed', tasks: [lapsed] })

    const [ticked] = replay(past, [{ kind: 'checkOff', id: 'c1', taskId: 'lift', checkOff: CHECK_OFF }]).tasks

    expect(ticked.state).toBe('done')
    expect(outcomeLine(ticked)).toBeUndefined()
  })

  it('adds a new task where it was expected to go, once', () => {
    const add: Change = {
      kind: 'addTask',
      id: 'c1',
      taskId: 'new',
      task: { title: 'Call the vet', day: TODAY, dueDate: null, goalId: 'goal-strong', timeOfDay: null },
      goalLabel: 'Be strong',
      place: { week: WEEK, day: TODAY },
    }

    const shown = replay(weekOf([laundry]), [add])

    expect(shown.tasks.map((task) => task.id)).toEqual(['laundry', 'new'])
    expect(shown.tasks[1]).toMatchObject({
      title: 'Call the vet',
      origin: 'byHand',
      state: 'open',
      goalId: 'goal-strong',
      goalLabel: 'Be strong',
      week: WEEK,
      plannedDay: TODAY,
      placedByHand: true,
      atClose: 'carriesOver',
    })
    // Once the week read has it, the server's copy is what shows.
    expect(replay(weekOf([laundry, aTask('new', { title: 'From the server' })]), [add]).tasks.map((task) => task.title)).toEqual([
      'laundry',
      'From the server',
    ])
    expect(replay(weekOf([laundry], { week: NEXT }), [add]).tasks).toHaveLength(1)
  })

  describe('a quitting goal\'s days', () => {
    const MON = '2026-11-09'
    const TUE = '2026-11-10'
    const quitting = {
      id: 'sugar',
      label: 'Quit sugar',
      days: [
        { goalId: 'sugar', day: MON, held: true, urge: 'some' as const },
        { goalId: 'sugar', day: TUE, held: null, urge: null },
      ],
    }
    const daysOf = (week: Week) => week.quittingGoals[0].days.map(({ held, urge }) => ({ held, urge }))

    it('answers, rates, and clears each, leaving the other half of the day', () => {
      const shown = replay(weekOf([], { quittingGoals: [quitting] }), [
        { kind: 'answerQuitDay', id: 'c1', goalId: 'sugar', day: TUE, held: false },
        { kind: 'rateUrge', id: 'c2', goalId: 'sugar', day: TUE, level: 'strong' },
        { kind: 'clearQuitDay', id: 'c3', goalId: 'sugar', day: MON },
      ])
      expect(daysOf(shown)).toEqual([
        { held: null, urge: 'some' },
        { held: false, urge: 'strong' },
      ])

      const cleared = replay(shown, [{ kind: 'clearUrgeRating', id: 'c4', goalId: 'sugar', day: TUE }])
      expect(daysOf(cleared)[1]).toEqual({ held: false, urge: null })
    })

    it('does nothing when the goal or the day is not in the week', () => {
      const week = weekOf([], { quittingGoals: [quitting] })
      const shown = replay(week, [
        { kind: 'answerQuitDay', id: 'c1', goalId: 'smoking', day: MON, held: true },
        { kind: 'answerQuitDay', id: 'c2', goalId: 'sugar', day: '2026-11-02', held: true },
      ])
      expect(shown).toEqual(week)
    })
  })
})

describe('replay, the counts', () => {
  const NONE = { goalSessions: 0, upkeep: 0, added: 0 }
  const marks = (counted: Record<string, typeof NONE>) =>
    Object.entries(counted).map(([day, counts]) => ({ day, cap: 2, full: false, counts }))

  it("moves a placed task's count from the bank to its day, and marks the day full at its cap", () => {
    const stored = weekOf([laundry, ballot], {
      counts: { goalSessions: 0, goals: 0, upkeep: 0, added: 2 },
      days: marks({ [TODAY]: { ...NONE, added: 1 }, '2026-11-12': NONE }),
    })

    const shown = replay(stored, [{ kind: 'place', id: 'c1', taskId: 'ballot', week: WEEK, day: TODAY }])

    expect(shown.days[0]).toMatchObject({ counts: { ...NONE, added: 2 }, full: true })
    expect(shown.counts.added).toBe(2)
  })

  it('moves the counts with a move between days, a swap and back to the bank', () => {
    const stored = weekOf([laundry, ballot], {
      days: marks({ [TODAY]: { ...NONE, added: 1 }, '2026-11-12': NONE }),
    })

    const moved = replay(stored, [{ kind: 'place', id: 'c1', taskId: 'laundry', week: WEEK, day: '2026-11-12' }])
    expect(moved.days.map((mark) => mark.counts?.added)).toEqual([0, 1])

    const swapped = replay(stored, [{ kind: 'swap', id: 'c1', taskId: 'laundry', week: WEEK, bankTaskId: 'ballot', day: TODAY }])
    expect(swapped.days.map((mark) => mark.counts?.added)).toEqual([1, 0])

    const banked = replay(stored, [{ kind: 'toBank', id: 'c1', taskId: 'laundry', week: WEEK }])
    expect(banked.days.map((mark) => mark.counts?.added)).toEqual([0, 0])
  })

  it("moves a recurring item's task under an aspiration as goal work", () => {
    const stretch = aTask('stretch', { recurringItemId: 'stretch', aspiration: { id: 'asp-fit', name: 'Be fit', position: 1 }, plannedDay: TODAY })
    const stored = weekOf([stretch], { days: marks({ [TODAY]: { ...NONE, goalSessions: 1 }, '2026-11-12': NONE }) })

    const moved = replay(stored, [{ kind: 'place', id: 'c1', taskId: 'stretch', week: WEEK, day: '2026-11-12' }])

    expect(moved.days.map((mark) => mark.counts)).toEqual([NONE, { ...NONE, goalSessions: 1 }])
  })

  it('counts a task added offline in the week, and on its day', () => {
    const stored = weekOf([], { days: marks({ [TODAY]: NONE }) })

    const shown = replay(stored, [
      { kind: 'addTask', id: 'c1', taskId: 'stamps', task: { title: 'Buy stamps', day: TODAY }, goalLabel: null, place: { week: WEEK, day: TODAY } },
    ])

    expect(shown.counts.added).toBe(1)
    expect(shown.days[0].counts?.added).toBe(1)
  })

  it('leaves the counts alone for a check-off, and a week not yet open as sent', () => {
    const stored = weekOf([laundry, ballot], { days: [{ day: TODAY, cap: 2, full: false, counts: null }] })

    const shown = replay(stored, [
      { kind: 'checkOff', id: 'c1', taskId: 'laundry', checkOff: CHECK_OFF },
      { kind: 'place', id: 'c2', taskId: 'ballot', week: WEEK, day: TODAY },
    ])

    expect(shown.days).toEqual(stored.days)
    expect(shown.counts).toEqual(stored.counts)
  })
})

describe('replay after a Thursday wrap-up (spec 118)', () => {
  const THURSDAY = '2026-11-12'
  const SATURDAY = '2026-11-14'
  const leftover = ['2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']
  const current = (tasks: Task[]) =>
    aWeekRead({ week: NEXT, tasks, days: leftover.map((day) => ({ day, cap: 4, full: false, counts: null })) })

  it('puts a bank task placed on a leftover day there, in the current week', () => {
    const shown = replay(current([aTask('call', { week: NEXT })]), [
      { kind: 'place', id: 'c1', taskId: 'call', week: NEXT, day: SATURDAY },
    ])

    expect(shown.tasks[0]).toMatchObject({ week: NEXT, plannedDay: SATURDAY, placedByHand: true })
  })

  it('shows a task added on today there', () => {
    const shown = replay(current([]), [
      {
        kind: 'addTask',
        id: 'c1',
        taskId: 'bank',
        task: { title: 'Call the bank', day: THURSDAY },
        goalLabel: null,
        place: predictedPlace({ title: 'Call the bank', day: THURSDAY }, current([]), THURSDAY),
      },
    ])

    expect(shown.tasks[0]).toMatchObject({ id: 'bank', week: NEXT, plannedDay: THURSDAY })
  })

  it('shows a waiting step put on a leftover day', () => {
    const step = aTask('step', { week: null, goalId: 'goal-garage', origin: 'byHand' })

    const shown = replay(current([]), [{ kind: 'place', id: 'c1', taskId: 'step', week: NEXT, day: SATURDAY, task: step }])

    expect(shown.tasks[0]).toMatchObject({ id: 'step', week: NEXT, plannedDay: SATURDAY })
  })
})

describe("replay, a waiting step put on a day (spec 031)", () => {
  const step = aTask('step', { week: null, goalId: 'goal-garage', origin: 'byHand' })

  it('shows it on its day when the day is in the stored week', () => {
    const shown = replay(weekOf([laundry]), [{ kind: 'place', id: 'c1', taskId: 'step', week: WEEK, day: '2026-11-13', task: step }])

    expect(shown.tasks.at(-1)).toMatchObject({ id: 'step', week: WEEK, plannedDay: '2026-11-13', placedByHand: true })
  })

  it('leaves the week alone when the day is in another', () => {
    const stored = weekOf([laundry])

    expect(replay(stored, [{ kind: 'place', id: 'c1', taskId: 'step', week: WEEK, day: '2026-11-18', task: step }])).toEqual(stored)
  })
})

describe('predictedPlace', () => {
  const current = weekOf([], { nextWeekOpen: true })
  const task = { title: 'Call the vet', day: null, dueDate: null, goalId: null, timeOfDay: null }

  it('goes on the day it was added to, from today on in an open week', () => {
    expect(predictedPlace({ ...task, day: TODAY }, current, TODAY)).toEqual({ week: WEEK, day: TODAY })
    expect(predictedPlace({ ...task, day: '2026-11-17' }, current, TODAY)).toEqual({ week: NEXT, day: '2026-11-17' })
  })

  // The server pins it to its day in any week from the current one on (API #50). A week the
  // phone doesn't store isn't replayed, so this only gives the line.
  it('goes on its day in a week not yet open, or with no week known', () => {
    expect(predictedPlace({ ...task, day: '2026-11-17' }, weekOf([]), TODAY)).toEqual({ week: NEXT, day: '2026-11-17' })
    expect(predictedPlace({ ...task, day: '2026-12-12' }, current, TODAY)).toEqual({ week: '2026-12-07', day: '2026-12-12' })
    expect(predictedPlace({ ...task, day: '2026-12-12' }, undefined, TODAY)).toEqual({ week: '2026-12-07', day: '2026-12-12' })
  })

  it("goes in this week's bank for a day before today", () => {
    expect(predictedPlace({ ...task, day: '2026-11-10' }, current, TODAY)).toEqual({ week: WEEK, day: null })
  })

  // After a wrap-up the days from today to the new Monday belong to the current week (spec 118).
  it('goes on today or a leftover day in the current week, after a wrap-up', () => {
    const wrappedUp = weekOf([], { week: NEXT })
    expect(predictedPlace({ ...task, day: TODAY }, wrappedUp, TODAY)).toEqual({ week: NEXT, day: TODAY })
    expect(predictedPlace({ ...task, day: '2026-11-13' }, wrappedUp, TODAY)).toEqual({ week: NEXT, day: '2026-11-13' })
    expect(predictedPlace({ ...task, day: '2026-11-10' }, wrappedUp, TODAY)).toEqual({ week: NEXT, day: null })
  })

  it("goes in the bank of its due week, this week's when it's due now or overdue", () => {
    expect(predictedPlace(task, current, TODAY)).toEqual({ week: WEEK, day: null })
    expect(predictedPlace({ ...task, dueDate: '2026-11-01' }, current, TODAY)).toEqual({ week: WEEK, day: null })
    expect(predictedPlace({ ...task, dueDate: '2026-11-19' }, current, TODAY)).toEqual({ week: NEXT, day: null })
  })

  it('goes nowhere on the plan when due after the open weeks, or with no week known', () => {
    expect(predictedPlace({ ...task, dueDate: '2026-12-01' }, current, TODAY)).toBeNull()
    expect(predictedPlace({ ...task, dueDate: '2026-11-19' }, weekOf([]), TODAY)).toBeNull()
    expect(predictedPlace(task, undefined, TODAY)).toBeNull()
  })
})
