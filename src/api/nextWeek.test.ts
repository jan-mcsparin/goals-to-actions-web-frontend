import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  answerStillMatters,
  checkOffTask,
  getSettings,
  getWeek,
  placeTask,
  planNextWeek,
  setPlanNextWeek,
  wrapUpWeek,
} from './client.ts'
import { RefusedError } from './errors.ts'
import { resetStore } from './mockStore.ts'
import { readBank, readDay } from '../test/plan.ts'
import { checkOffAt, isInBank } from '../domain/tasks.ts'

const THIS_WEEK = '2026-11-09'
const NEXT_WEEK = '2026-11-16'

// Sunday 15 Nov 2026, just before and just after next week opens when set to Sunday evening.
const SUNDAY_BEFORE = new Date(2026, 10, 15, 17, 59)
const SUNDAY_EVENING = new Date(2026, 10, 15, 18, 0)
const TUESDAY_MORNING = new Date(2026, 10, 10, 9, 0)

function at(moment: Date) {
  vi.setSystemTime(moment)
}

beforeEach(async () => {
  vi.useFakeTimers()
  at(new Date(2026, 10, 11, 9, 0))
  resetStore()
  // These tests open next week the way it opened before #118: on Sunday evening.
  await setPlanNextWeek('sundayEvening')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('getWeek and next week', () => {
  it('says this week is current, and that next week is not open yet, on a Wednesday', async () => {
    const week = await getWeek()

    expect(week).toMatchObject({ week: THIS_WEEK, isCurrent: true, nextWeekOpen: false })
    // As the API does: a week not open yet reads with nothing in it, not as missing.
    expect(await getWeek(NEXT_WEEK)).toMatchObject({ week: NEXT_WEEK, isCurrent: false, tasks: [] })
  })

  it('opens next week from 6 p.m. on Sunday when set to, not before', async () => {
    at(SUNDAY_BEFORE)
    expect((await getWeek()).nextWeekOpen).toBe(false)

    at(SUNDAY_EVENING)
    expect((await getWeek()).nextWeekOpen).toBe(true)
  })

  it('reads next week with tasks of its own, all in the bank', async () => {
    at(SUNDAY_EVENING)

    const next = await getWeek(NEXT_WEEK)

    expect(next).toMatchObject({ week: NEXT_WEEK, isCurrent: false, nextWeekOpen: true })
    expect(next.tasks.length).toBeGreaterThan(0)
    expect(next.tasks.every((task) => task.week === NEXT_WEEK && isInBank(task))).toBe(true)
    expect(next.goals.length).toBeGreaterThan(0)
  })

  it("keeps next week's tasks out of this week's bank", async () => {
    at(SUNDAY_EVENING)

    const bank = await readBank()

    expect(bank.tasks.every((task) => task.week === THIS_WEEK)).toBe(true)
  })

  it("reads next week's bank once it's open, and empty before", async () => {
    expect((await readBank(NEXT_WEEK)).tasks).toEqual([])

    at(SUNDAY_EVENING)
    const bank = await readBank(NEXT_WEEK)

    expect(bank.week).toBe(NEXT_WEEK)
    expect(bank.tasks.length).toBeGreaterThan(0)
    expect(bank.tasks.every((task) => task.week === NEXT_WEEK)).toBe(true)
  })

  it('refuses to check off a task in next week, and lets it be placed', async () => {
    at(SUNDAY_EVENING)
    const [task] = (await getWeek(NEXT_WEEK)).tasks

    await expect(checkOffTask(task.id, checkOffAt(SUNDAY_EVENING))).rejects.toThrow()
    await placeTask(task.id, NEXT_WEEK, '2026-11-17')

    const placed = (await getWeek(NEXT_WEEK)).tasks.find((candidate) => candidate.id === task.id)
    expect(placed).toMatchObject({ plannedDay: '2026-11-17', placedByHand: true })
  })
})

describe('when next week opens on its own (the setting)', () => {
  it('is when the week starts unless chosen otherwise', async () => {
    resetStore()

    expect(await getSettings()).toEqual({ intensity: 'normal', planNextWeek: 'whenWeekStarts' })
    at(new Date(2026, 10, 15, 23, 59))
    expect((await getWeek()).nextWeekOpen).toBe(false)
  })

  it.each([
    ['fridayEvening', new Date(2026, 10, 13, 17, 59), new Date(2026, 10, 13, 18, 0), '2026-11-13'],
    ['saturdayMorning', new Date(2026, 10, 14, 6, 59), new Date(2026, 10, 14, 7, 0), '2026-11-14'],
    ['sundayEvening', SUNDAY_BEFORE, SUNDAY_EVENING, '2026-11-15'],
  ] as const)('opens it at %s, saying it was planned that day', async (choice, before, moment, day) => {
    await setPlanNextWeek(choice)

    at(before)
    expect((await getWeek()).nextWeekOpen).toBe(false)
    at(moment)
    expect((await getWeek()).nextWeekOpen).toBe(true)
    expect((await getWeek(NEXT_WEEK)).plannedOn).toBe(day)
  })

  it('saves the choice with the intensity, and returns both', async () => {
    expect(await setPlanNextWeek('fridayEvening')).toEqual({ intensity: 'normal', planNextWeek: 'fridayEvening' })
    expect(await getSettings()).toEqual({ intensity: 'normal', planNextWeek: 'fridayEvening' })
  })

  it('opens next week on the next read when the chosen moment has already passed', async () => {
    await setPlanNextWeek('whenWeekStarts')
    at(new Date(2026, 10, 14, 12, 0))
    expect((await getWeek()).nextWeekOpen).toBe(false)

    await setPlanNextWeek('saturdayMorning')

    expect((await getWeek()).nextWeekOpen).toBe(true)
  })

  it('keeps next week open once opened, whatever is chosen after', async () => {
    at(SUNDAY_EVENING)
    expect((await getWeek()).nextWeekOpen).toBe(true)

    await setPlanNextWeek('whenWeekStarts')

    expect((await getWeek()).nextWeekOpen).toBe(true)
  })
})

describe('planNextWeek', () => {
  beforeEach(async () => {
    await setPlanNextWeek('whenWeekStarts')
    at(TUESDAY_MORNING)
  })

  it('opens next week on a Tuesday and returns it, planned today', async () => {
    const next = await planNextWeek(NEXT_WEEK)

    expect(next).toMatchObject({ week: NEXT_WEEK, status: 'open', isCurrent: false, nextWeekOpen: true })
    expect(next.plannedOn).toBe('2026-11-10')
    expect(next.tasks.length).toBeGreaterThan(0)
    expect(await getWeek()).toMatchObject({ week: THIS_WEEK, isCurrent: true, nextWeekOpen: true, plannedOn: null })
  })

  it('changes nothing when sent again, the day it was planned included', async () => {
    const first = await planNextWeek(NEXT_WEEK)
    at(new Date(2026, 10, 12, 9, 0))

    expect(await planNextWeek(NEXT_WEEK)).toEqual(first)
  })

  it("leaves this week alone: nothing is wrapped up", async () => {
    const before = await getWeek()

    await planNextWeek(NEXT_WEEK)

    expect((await getWeek()).tasks).toEqual(before.tasks)
  })

  it('refuses any week but next week', async () => {
    await expect(planNextWeek(THIS_WEEK)).rejects.toThrow(RefusedError)
    await expect(planNextWeek('2026-11-23')).rejects.toThrow(RefusedError)
  })

  it('has no planned day once that week has started', async () => {
    await planNextWeek(NEXT_WEEK)
    at(new Date(2026, 10, 16, 9, 0))

    expect((await getWeek()).plannedOn).toBeNull()
  })
})

describe('what closing does', () => {
  it('says a by-hand task carries over, a goal session ends, and a done task has nothing', async () => {
    const { tasks } = await getWeek()
    const atClose = (id: string) => tasks.find((task) => task.id === id)?.atClose

    expect(atClose('task-dentist')).toBe('carriesOver')
    expect(atClose('task-lift-bank')).toBe('ends')
    expect(atClose('task-lift-mon')).toBeNull()
  })
})

describe('wrapUpWeek', () => {
  it('is refused until next week is open', async () => {
    await expect(wrapUpWeek(THIS_WEEK)).rejects.toThrow()
  })

  it("carries over what carries over, ends the rest, and makes next week the current one", async () => {
    at(SUNDAY_EVENING)

    const next = await wrapUpWeek(THIS_WEEK)

    expect(next).toMatchObject({ week: NEXT_WEEK, isCurrent: true })
    const dentist = next.tasks.find((task) => task.id === 'task-dentist')
    expect(dentist).toMatchObject({ week: NEXT_WEEK, plannedDay: null, carriedOver: 3, state: 'open' })
    expect(next.tasks.map((task) => task.id)).not.toContain('task-lift-bank')
    expect((await getWeek()).week).toBe(NEXT_WEEK)
  })

  it('keeps a rolled-over task on its old day in the week it closed, as rolled over (spec 081)', async () => {
    at(SUNDAY_EVENING)
    await placeTask('task-dentist', THIS_WEEK, '2026-11-15')
    await wrapUpWeek(THIS_WEEK)

    const closed = (await getWeek(THIS_WEEK)).tasks.find((task) => task.id === 'task-dentist')
    expect(closed).toMatchObject({ week: THIS_WEEK, plannedDay: '2026-11-15', weekOutcome: 'rolledOver', state: 'open' })
  })

  // Today on that Sunday reads the week it's in, which has just closed.
  it('still reads the week it closed, as no longer current', async () => {
    at(SUNDAY_EVENING)
    await wrapUpWeek(THIS_WEEK)

    expect(await getWeek(THIS_WEEK)).toMatchObject({ week: THIS_WEEK, isCurrent: false })
  })

  it('changes nothing when sent again', async () => {
    at(SUNDAY_EVENING)
    const first = await wrapUpWeek(THIS_WEEK)

    const again = await wrapUpWeek(THIS_WEEK)

    expect(again.tasks.map((task) => task.id).sort()).toEqual(first.tasks.map((task) => task.id).sort())
  })

  it('refuses a week that is not the current one', async () => {
    at(SUNDAY_EVENING)

    await expect(wrapUpWeek(NEXT_WEEK)).rejects.toThrow()
  })
})

describe('answerStillMatters', () => {
  it("is listed with the day's plan, whichever day it's on", async () => {
    const day = await readDay('2026-11-11')

    expect(day.stillMatters.map((task) => task.id)).toEqual(['task-dentist'])
    await answerStillMatters('task-dentist', { answer: 'keep' })
    expect((await readDay('2026-11-11')).stillMatters).toEqual([])
  })

  it('marks a task that rolled over twice', async () => {
    const { tasks } = await getWeek()

    expect(tasks.find((task) => task.id === 'task-dentist')?.stillMatters).toBe(true)
  })

  it('keeps it, and stops asking', async () => {
    const kept = await answerStillMatters('task-dentist', { answer: 'keep' })

    expect(kept).toMatchObject({ state: 'open', stillMatters: false, week: THIS_WEEK })
  })

  it('schedules it on a day, placed by hand', async () => {
    const scheduled = await answerStillMatters('task-dentist', {
      answer: 'schedule',
      week: THIS_WEEK,
      day: '2026-11-13',
    })

    expect(scheduled).toMatchObject({ plannedDay: '2026-11-13', placedByHand: true, stillMatters: false })
  })

  it('drops it, and it leaves the week', async () => {
    const dropped = await answerStillMatters('task-dentist', { answer: 'drop' })

    expect(dropped.state).toBe('dropped')
    expect((await getWeek()).tasks.map((task) => task.id)).not.toContain('task-dentist')
  })

  it('refuses a task that is not asking', async () => {
    await expect(answerStillMatters('task-lift-bank', { answer: 'keep' })).rejects.toThrow()
  })
})
