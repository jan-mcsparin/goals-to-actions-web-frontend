import { describe, expect, it } from 'vitest'
import type { ComingUpWeek } from '../api/types.ts'
import { aTask } from '../test/tasks.ts'
import { comingUpDays, initiallyOpen, markerLine, nextUpLine } from './comingUp.ts'

function aComingUpWeek(fields: Partial<ComingUpWeek> = {}): ComingUpWeek {
  return {
    week: '2026-11-23',
    status: 'notOpen',
    counts: { goalSessions: 0, goals: 0, upkeep: 0, added: 0 },
    tasks: [],
    checkIns: [],
    deadlines: [],
    ...fields,
  }
}

const checkIn = { goalId: 'g-endurance', goalLabel: 'Have endurance', milestoneId: 'm3', position: 3, of: 4 }
const deadline = { goalId: 'g-look', goalLabel: 'Look good' }

describe('markerLine', () => {
  it('is left out when the week has no check-ins or deadlines', () => {
    expect(markerLine(aComingUpWeek())).toBeUndefined()
  })

  it('names one check-in', () => {
    expect(markerLine(aComingUpWeek({ checkIns: [{ ...checkIn, day: '2026-11-25' }] }))).toBe('1 check-in')
  })

  it('names deadlines in the plural', () => {
    const deadlines = [
      { ...deadline, day: '2026-11-24' },
      { ...deadline, goalId: 'g-2', day: '2026-11-26' },
    ]
    expect(markerLine(aComingUpWeek({ deadlines }))).toBe('2 deadlines')
  })

  it('joins both', () => {
    const week = aComingUpWeek({
      checkIns: [{ ...checkIn, day: '2026-11-25' }],
      deadlines: [{ ...deadline, day: '2026-11-24' }],
    })
    expect(markerLine(week)).toBe('1 check-in · 1 deadline')
  })
})

describe('comingUpDays', () => {
  it('is empty for a week with nothing dated', () => {
    expect(comingUpDays(aComingUpWeek(), [])).toEqual([])
  })

  it('merges tasks, check-ins and deadlines by day, in that order within a day', () => {
    const week = aComingUpWeek({
      tasks: [
        aTask('Haircut', { week: '2026-11-23', plannedDay: '2026-11-25' }),
        aTask('Groceries', { week: '2026-11-23', plannedDay: '2026-11-27' }),
      ],
      checkIns: [{ ...checkIn, day: '2026-11-25' }],
      deadlines: [{ ...deadline, day: '2026-11-24' }, { ...deadline, goalId: 'g-2', goalLabel: 'Run 10k', day: '2026-11-25' }],
    })
    const days = comingUpDays(week, [])
    expect(days.map((day) => day.label)).toEqual(['Tue 24', 'Wed 25', 'Fri 27'])
    expect(days[1].rows.map((row) => row.title)).toEqual(['Haircut', 'Check in: Have endurance', 'Deadline: Run 10k'])
  })

  it('reads a task set to a day with a time by its time, and opens its day', () => {
    const task = aTask('Haircut', { plannedDay: '2026-11-25', timeOfDay: { kind: 'at', time: '16:30' } })
    const [day] = comingUpDays(aComingUpWeek({ tasks: [task] }), [])
    expect(day.rows[0]).toMatchObject({ kind: 'task', title: 'Haircut', detail: 'at 4:30 p.m.', opens: { day: '2026-11-25' } })
  })

  it('says Due for a task listed by its due date, and opens that day', () => {
    const task = aTask('Renew passport', { week: null, dueDate: '2026-11-24' })
    const [day] = comingUpDays(aComingUpWeek({ tasks: [task] }), [])
    expect(day.date).toBe('2026-11-24')
    expect(day.rows[0]).toMatchObject({ detail: 'Due', opens: { day: '2026-11-24' } })
  })

  it('gives a task set to a day with no time no second line', () => {
    const task = aTask('Call Mum', { plannedDay: '2026-11-26', dueDate: '2026-11-28' })
    const [day] = comingUpDays(aComingUpWeek({ tasks: [task] }), [])
    expect(day.date).toBe('2026-11-26')
    expect(day.rows[0].detail).toBeUndefined()
  })

  it("names a one-off goal's step by its goal, before its time", () => {
    const step = aTask('Book the chalet', {
      origin: 'byHand',
      goalId: 'g-ski',
      goalLabel: 'Plan the ski trip',
      plannedDay: '2026-11-25',
    })
    const timed = { ...step, id: 'Pack', title: 'Pack', timeOfDay: { kind: 'at' as const, time: '16:30' } }
    const [day] = comingUpDays(aComingUpWeek({ tasks: [step, timed] }), ['g-ski'])
    expect(day.rows.map((row) => row.detail)).toEqual(['Step · Plan the ski trip', 'Step · Plan the ski trip · at 4:30 p.m.'])
  })

  it("gives a building goal's hand-added task no goal name", () => {
    const task = aTask('Buy shoes', { origin: 'byHand', goalId: 'g-fit', goalLabel: 'Be fit', dueDate: '2026-11-27', week: null })
    const [day] = comingUpDays(aComingUpWeek({ tasks: [task] }), ['g-ski'])
    expect(day.rows[0].detail).toBe('Due')
  })

  it('reads a check-in and a deadline, each opening its goal', () => {
    const week = aComingUpWeek({
      checkIns: [{ ...checkIn, day: '2026-11-25' }],
      deadlines: [{ ...deadline, day: '2026-11-26' }],
    })
    const rows = comingUpDays(week, []).flatMap((day) => day.rows)
    expect(rows).toEqual([
      {
        key: 'checkIn-m3',
        kind: 'checkIn',
        title: 'Check in: Have endurance',
        detail: 'Milestone 3 of 4 · opens the goal',
        opens: { goalId: 'g-endurance' },
      },
      { key: 'deadline-g-look', kind: 'deadline', title: 'Deadline: Look good', detail: 'Opens the goal', opens: { goalId: 'g-look' } },
    ])
  })
})

describe('initiallyOpen', () => {
  it('opens the first two weeks only', () => {
    expect([0, 1, 2, 11].map(initiallyOpen)).toEqual([true, true, false, false])
  })
})

describe('nextUpLine', () => {
  const today = '2026-11-23' // a Monday

  it('names a set task by weekday and time', () => {
    const task = aTask('Haircut', { plannedDay: '2026-11-25', timeOfDay: { kind: 'at', time: '16:30' } })
    expect(nextUpLine(task, today)).toBe('Coming up: Haircut · Wed at 4:30 p.m.')
  })

  it('says due before the day of a task there by its due date', () => {
    const task = aTask('Renew passport', { week: null, dueDate: '2026-11-24' })
    expect(nextUpLine(task, today)).toBe('Coming up: Renew passport · due Tue')
  })

  it('names the weekday alone 6 days out, and adds the date 7 days out', () => {
    expect(nextUpLine(aTask('A', { plannedDay: '2026-11-29' }), today)).toBe('Coming up: A · Sun')
    expect(nextUpLine(aTask('B', { plannedDay: '2026-11-30' }), today)).toBe('Coming up: B · Mon, Nov 30')
    expect(nextUpLine(aTask('C', { plannedDay: '2026-12-16' }), today)).toBe('Coming up: C · Wed, Dec 16')
  })

  it("is left out once its day is today or past (a stored read from before)", () => {
    expect(nextUpLine(aTask('A', { plannedDay: today }), today)).toBeUndefined()
    expect(nextUpLine(aTask('B', { plannedDay: '2026-11-20' }), today)).toBeUndefined()
  })

  it('is left out with nothing next, or a stored week from before nextUp', () => {
    expect(nextUpLine(null, today)).toBeUndefined()
    expect(nextUpLine(undefined, today)).toBeUndefined()
  })
})
