import { describe, expect, it } from 'vitest'
import type { NewTask } from '../api/types.ts'
import { aTask } from '../test/tasks.ts'
import type { Change } from './replay.ts'
import { orderLine, reordered, replayTasks, stepCount, stepHeading, stepPlace, stepRows } from './steps.ts'

const GOAL = 'goal-garage'
const CHECK_OFF = { completedAt: '2026-11-11T16:00:00.000Z', completedOn: '2026-11-11', valueLogged: null }

function aStep(id: string, fields: Parameters<typeof aTask>[1] = {}) {
  return aTask(id, { goalId: GOAL, origin: 'byHand', week: null, ...fields })
}

describe('stepRows', () => {
  it("says where each step is: its day, with a time; this or next week's bank; or not in a week yet", () => {
    const rows = stepRows([
      aStep('on-a-day', { week: '2026-11-30', plannedDay: '2026-12-02' }),
      aStep('timed', { week: '2026-11-30', plannedDay: '2026-12-02', timeOfDay: { kind: 'at', time: '16:30' } }),
      aStep('bank', { week: '2026-11-30' }),
      aStep('rolled', { week: '2026-11-23' }),
      aStep('next-bank', { week: '2026-12-07' }),
      aStep('due', { dueDate: '2026-12-04' }),
      aStep('waiting'),
    ], '2026-12-01')

    expect(rows.map((row) => [row.stepId, row.line])).toEqual([
      ['on-a-day', 'Wed, Dec 2'],
      ['timed', 'Wed, Dec 2 at 4:30 p.m.'],
      ['bank', "In this week's bank"],
      ['rolled', "In this week's bank"],
      ['next-bank', "In next week's bank"],
      ['due', 'Not in a week yet · due Fri, Dec 4'],
      ['waiting', 'Not in a week yet'],
    ])
    expect(rows.map((row) => row.waiting)).toEqual([false, false, false, false, false, true, true])
  })

  it('shows a done step checked, reading Done, in its place', () => {
    const rows = stepRows([aStep('first', { state: 'done', week: '2026-11-09', plannedDay: '2026-11-10' }), aStep('second')], '2026-12-01')

    expect(rows.map((row) => [row.stepId, row.done, row.line])).toEqual([
      ['first', true, 'Done'],
      ['second', false, 'Not in a week yet'],
    ])
    expect(rows[0].title).toBe('first')
  })

  it('lets a step be ticked once its week has started, or while it waits, as the API does', () => {
    const rows = stepRows(
      [
        aStep('this-week', { week: '2026-11-30', plannedDay: '2026-12-02' }),
        aStep('last-week', { week: '2026-11-23' }),
        aStep('next-week', { week: '2026-12-07', plannedDay: '2026-12-08' }),
        aStep('waiting'),
      ],
      '2026-12-01',
    )

    expect(rows.map((row) => [row.stepId, row.tickable])).toEqual([
      ['this-week', true],
      ['last-week', true],
      ['next-week', false],
      ['waiting', true],
    ])
  })
})

describe('stepRows after a Thursday wrap-up (spec 118)', () => {
  it("counts the new week as this week: its bank is this week's, and its steps can be ticked", () => {
    const [row] = stepRows([aStep('bank', { week: '2026-11-16' })], '2026-11-12', '2026-11-16')

    expect(row).toMatchObject({ line: "In this week's bank", tickable: true })
  })
})

describe('stepCount', () => {
  it('counts the steps done out of those listed', () => {
    expect(stepCount([])).toBe('No steps yet')
    expect(stepCount([aStep('a', { state: 'done' }), aStep('b')])).toBe('1 of 2 done')
    expect(stepCount([aStep('a', { state: 'done' }), aStep('b', { state: 'done' })])).toBe('2 of 2 done')
  })
})

describe("a step's place in the hand order", () => {
  const steps = ['a', 'b', 'c', 'd', 'e'].map((id) => aStep(id))

  it('reads as Step 4 of 5 and 4th of 5', () => {
    const place = stepPlace(steps, 'd')!

    expect([stepHeading(place), orderLine(place)]).toEqual(['Step 4 of 5', '4th of 5'])
    expect(orderLine(stepPlace(steps, 'a')!)).toBe('1st of 5')
    expect(stepPlace(steps, 'z')).toBeUndefined()
  })

  it('moves a step one place up or down, and not past either end', () => {
    expect(reordered(steps, 'd', 'up')).toEqual(['a', 'b', 'd', 'c', 'e'])
    expect(reordered(steps, 'd', 'down')).toEqual(['a', 'b', 'c', 'e', 'd'])
    expect(reordered(steps, 'a', 'up')).toBeUndefined()
    expect(reordered(steps, 'e', 'down')).toBeUndefined()
  })
})

describe('replayTasks after a Thursday wrap-up (spec 118)', () => {
  const current = { week: '2026-11-16', days: [{ day: '2026-11-12' }] }

  it('puts a step placed on a leftover day in the new week', () => {
    const change: Change = { kind: 'place', id: 'c1', taskId: 'step', week: '2026-11-16', day: '2026-11-14' }

    expect(replayTasks([aStep('step')], [change], GOAL, current)[0]).toMatchObject({ week: '2026-11-16', plannedDay: '2026-11-14' })
  })

  it("puts a waiting step done today in the new week, and one done before the wrap-up in that day's week", () => {
    const today = { ...CHECK_OFF, completedOn: '2026-11-12' }
    const before = { ...CHECK_OFF, completedOn: '2026-11-10' }

    expect(replayTasks([aStep('a')], [{ kind: 'checkOff', id: 'c1', taskId: 'a', checkOff: today }], GOAL, current)[0].week).toBe('2026-11-16')
    expect(replayTasks([aStep('b')], [{ kind: 'checkOff', id: 'c2', taskId: 'b', checkOff: before }], GOAL, current)[0].week).toBe('2026-11-09')
  })
})

describe('replayTasks', () => {
  const waiting = aStep('waiting')
  const banked = aStep('banked', { week: '2026-11-09' })

  it('ticks and unticks a step, a waiting one landing on the day it was ticked', () => {
    const ticked = replayTasks([waiting, banked], [{ kind: 'checkOff', id: 'c1', taskId: 'waiting', checkOff: CHECK_OFF }], GOAL)

    expect(ticked[0]).toMatchObject({ state: 'done', week: '2026-11-09', plannedDay: '2026-11-11' })
    expect(ticked[1]).toBe(banked)
    const unticked = replayTasks(ticked, [{ kind: 'uncheck', id: 'c2', taskId: 'waiting' }], GOAL)
    expect(unticked[0]).toMatchObject({ state: 'open', completedOn: null })
  })

  it("puts a step on a day, in that day's week", () => {
    const change: Change = { kind: 'place', id: 'c1', taskId: 'waiting', week: '2026-11-09', day: '2026-11-18', task: waiting }

    expect(replayTasks([waiting], [change], GOAL)[0]).toMatchObject({ week: '2026-11-16', plannedDay: '2026-11-18', placedByHand: true })
  })

  it("adds a new step for this goal last, and leaves another goal's task out", () => {
    const added = (taskId: string, task: NewTask): Change => ({ kind: 'addTask', id: `c-${taskId}`, taskId, task, goalLabel: null, place: null })

    const steps = replayTasks(
      [waiting],
      [
        added('new', { title: 'Book the movers', goalId: GOAL, dueDate: '2026-12-04' }),
        added('other', { title: 'Lift', goalId: 'goal-strong' }),
        added('new', { title: 'Book the movers', goalId: GOAL, dueDate: '2026-12-04' }),
      ],
      GOAL,
    )

    expect(steps.map((step) => [step.id, step.title, step.week, step.dueDate])).toEqual([
      ['waiting', 'waiting', null, null],
      ['new', 'Book the movers', null, '2026-12-04'],
    ])
  })

  it('with no goal, adds the new tasks under no goal: the loose ones Keep life running lists (M9)', () => {
    const added = (taskId: string, task: NewTask): Change => ({ kind: 'addTask', id: `c-${taskId}`, taskId, task, goalLabel: null, place: null })

    const tasks = replayTasks([], [added('vet', { title: 'Call the vet' }), added('lift', { title: 'Lift', goalId: 'goal-strong' })], null)

    expect(tasks.map((task) => task.id)).toEqual(['vet'])
  })

  it('takes a new step where it is expected to go: a bank, or a day', () => {
    const steps = replayTasks(
      [],
      [{ kind: 'addTask', id: 'c1', taskId: 'new', task: { title: 'Pack', goalId: GOAL }, goalLabel: null, place: { week: '2026-11-09', day: null } }],
      GOAL,
    )

    expect(steps[0]).toMatchObject({ week: '2026-11-09', plannedDay: null })
  })

  it("sends a step to the bank (a waiting one to the change's week), back to Later, and renames it", () => {
    const steps = [aStep('day', { week: '2026-11-30', plannedDay: '2026-12-02' }), aStep('waiting'), aStep('bank', { week: '2026-11-30' })]
    const changes: Change[] = [
      { kind: 'toBank', id: 'c1', taskId: 'day', week: '2026-11-30' },
      { kind: 'toBank', id: 'c2', taskId: 'waiting', week: '2026-11-30' },
      { kind: 'later', id: 'c3', taskId: 'bank' },
      { kind: 'edit', id: 'c4', taskId: 'day', edit: { title: 'Book the condo', dueDate: null, timeOfDay: null } },
    ]

    const shown = replayTasks(steps, changes, GOAL)

    expect(shown.map((step) => [step.id, step.title, step.week, step.plannedDay])).toEqual([
      ['day', 'Book the condo', '2026-11-30', null],
      ['waiting', 'waiting', '2026-11-30', null],
      ['bank', 'bank', null, null],
    ])
  })
})
