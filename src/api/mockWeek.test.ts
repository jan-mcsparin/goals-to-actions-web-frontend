import { describe, expect, it } from 'vitest'
import { aTask } from '../test/tasks.ts'
import { countsOf, dayCountsOf, fixedDaysIn } from './mockWeek.ts'

const MONDAY = '2026-11-23'

describe('countsOf', () => {
  it('counts tasks by origin, and the goals the sessions are for', () => {
    const tasks = [
      aTask('lift-1', { goalId: 'lift' }),
      aTask('lift-2', { goalId: 'lift', state: 'done' }),
      aTask('run-1', { goalId: 'run' }),
      aTask('trash', { recurringItemId: 'trash' }),
      aTask('dentist'),
    ]
    expect(countsOf(tasks)).toEqual({ goalSessions: 3, goals: 2, upkeep: 1, added: 1 })
  })

  it("counts a recurring item's task under an aspiration as goal work, not a goal", () => {
    const fit = { id: 'asp-fit', name: 'Be fit', position: 1 }
    const tasks = [aTask('stretch', { recurringItemId: 'stretch', aspiration: fit }), aTask('trash', { recurringItemId: 'trash' })]
    expect(countsOf(tasks)).toEqual({ goalSessions: 1, goals: 0, upkeep: 1, added: 0 })
  })
})

describe('dayCountsOf', () => {
  it('counts only the tasks on that day', () => {
    const tasks = [
      aTask('lift-1', { goalId: 'lift', plannedDay: '2026-11-24' }),
      aTask('trash', { recurringItemId: 'trash', plannedDay: '2026-11-24' }),
      aTask('dentist', { plannedDay: '2026-11-25' }),
      aTask('bank'),
    ]
    expect(dayCountsOf(tasks, '2026-11-24')).toEqual({ goalSessions: 1, upkeep: 1, added: 0 })
  })
})

describe('fixedDaysIn', () => {
  it('finds a weekly item on each of its weekdays', () => {
    expect(fixedDaysIn({ kind: 'weekly', weekdays: ['tuesday'] }, MONDAY)).toEqual(['2026-11-24'])
    expect(fixedDaysIn({ kind: 'weekly', weekdays: ['monday', 'thursday'] }, MONDAY)).toEqual(['2026-11-23', '2026-11-26'])
  })

  it('finds a monthly item in the week that holds its day, and in no other', () => {
    expect(fixedDaysIn({ kind: 'monthly', dayOfMonth: 1 }, '2026-11-30')).toEqual(['2026-12-01'])
    expect(fixedDaysIn({ kind: 'monthly', dayOfMonth: 1 }, MONDAY)).toEqual([])
  })

  it("puts a day past a month's end on its last day", () => {
    expect(fixedDaysIn({ kind: 'monthly', dayOfMonth: 31 }, '2026-11-30')).toEqual(['2026-11-30'])
    expect(fixedDaysIn({ kind: 'monthly', dayOfMonth: 30 }, '2027-02-22')).toEqual(['2027-02-28'])
    expect(fixedDaysIn({ kind: 'monthly', dayOfMonth: 31 }, '2026-12-28')).toEqual(['2026-12-31'])
    expect(fixedDaysIn({ kind: 'monthly', dayOfMonth: 31 }, MONDAY)).toEqual([])
  })

  it('has none for a flexible item', () => {
    expect(fixedDaysIn({ kind: 'flexible', times: 2, period: 'week' }, MONDAY)).toEqual([])
  })
})
