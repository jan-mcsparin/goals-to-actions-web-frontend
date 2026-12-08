import { describe, expect, it } from 'vitest'
import type { Task, Week } from '../api/types.ts'
import {
  bankOf,
  bankRows,
  dayHeading,
  dayOf,
  goalSubline,
  rowSubline,
  groupByGoal,
  groupForList,
  outcomeLine,
  progress,
  timeLabel,
  waitingLine,
  type Day,
} from './today.ts'
import { aTask } from '../test/tasks.ts'
import { aWeekRead } from '../test/weeks.ts'

const DAY = '2026-11-11'

const fit = { id: 'asp-fit', name: 'Be fit', position: 2 }
const builder = { id: 'asp-build', name: 'Be a builder', position: 1 }

// What the week read says about each task's goal: its label and its aspiration.
const GOALS: Record<string, Pick<Task, 'goalLabel' | 'aspiration'>> = {
  'goal-strong': { goalLabel: 'Be strong', aspiration: fit },
  'goal-proto': { goalLabel: 'Prototype', aspiration: builder },
  'goal-read': { goalLabel: 'Read more', aspiration: null },
}

function task(id: string, fields: Partial<Task> = {}): Task {
  return aTask(id, { plannedDay: DAY, ...(fields.goalId ? GOALS[fields.goalId] : {}), ...fields })
}

// DayPlan became a Day drawn from the week (dayOf); a task's goal is named on the task.
function plan(tasks: Task[]): Day {
  return { date: DAY, tasks, stillMatters: [] }
}

function weekOf(tasks: Task[]): Week {
  return aWeekRead({ week: '2026-11-09', tasks })
}

function titles(rows: { task: Task }[]) {
  return rows.map((row) => row.task.title)
}

describe('dayOf', () => {
  it("gives the day's tasks, done ones included, and the week's Still matter? tasks", () => {
    const week = weekOf([
      task('Lift', { state: 'done' }),
      task('Thursday', { plannedDay: '2026-11-12' }),
      task('Bank', { plannedDay: null }),
      task('Asking', { plannedDay: '2026-11-13', stillMatters: true }),
    ])

    const day = dayOf(week, DAY)

    expect(day.date).toBe(DAY)
    expect(titles(day.tasks.map((task) => ({ task })))).toEqual(['Lift'])
    expect(day.stillMatters.map((task) => task.id)).toEqual(['Asking'])
  })
})

describe('a value logged on a done task (#32)', () => {
  const miles = { kind: 'amount', sessions: 4, amount: 25, unit: 'miles', effectiveFrom: '2026-11-09' } as const
  const lifts = { kind: 'count', sessions: 3, amount: null, unit: 'lifting sessions', effectiveFrom: '2026-10-05' } as const
  const weekGoal = (id: string, weeklyTarget: typeof miles | typeof lifts) => ({
    id,
    label: id,
    aspiration: null,
    weeklyTarget,
    progress: { done: 0, of: 1 },
  })

  function rowsOf(tasks: Task[]) {
    const week = aWeekRead({ week: '2026-11-09', tasks, goals: [weekGoal('goal-strong', miles), weekGoal('goal-proto', lifts)] })
    return groupForList(dayOf(week, DAY))[0].rows
  }

  function valueOf(tasks: Task[], id: string) {
    return rowsOf(tasks).find((row) => row.task.id === id)?.value
  }

  it('offers Add miles on a done task whose goal has an amount target this week', () => {
    expect(valueOf([task('Run', { goalId: 'goal-strong', state: 'done' })], 'Run')).toEqual({ unit: 'miles', logged: null, label: 'Add miles' })
  })

  it('reads what was logged', () => {
    expect(valueOf([task('Run', { goalId: 'goal-strong', state: 'done', valueLogged: 12.5 })], 'Run')).toEqual({
      unit: 'miles',
      logged: 12.5,
      label: '12.5 miles',
    })
  })

  it('offers nothing on an open task, a count goal’s task or one with no goal', () => {
    const tasks = [
      task('Open run', { goalId: 'goal-strong' }),
      task('Lift', { goalId: 'goal-proto', state: 'done' }),
      task('Laundry', { state: 'done' }),
    ]

    expect(rowsOf(tasks).map((row) => row.value)).toEqual([undefined, undefined, undefined])
  })

  it('offers it in By goal too', () => {
    const week = aWeekRead({ week: '2026-11-09', tasks: [task('Run', { goalId: 'goal-strong', state: 'done' })], goals: [weekGoal('goal-strong', miles)] })

    expect(groupByGoal(dayOf(week, DAY))[0].rows[0].value?.label).toBe('Add miles')
  })
})

describe('bankOf', () => {
  it("gives the week's open tasks not on a day, in the week's order", () => {
    const week = weekOf([task('Lift'), task('Dentist', { plannedDay: null }), task('Done', { plannedDay: null, state: 'done' }), task('Garage', { plannedDay: null })])

    expect(bankOf(week).map((task) => task.id)).toEqual(['Dentist', 'Garage'])
  })
})

describe('timeLabel', () => {
  it.each([
    [{ kind: 'by', time: '07:00' }, 'by 7 a.m.'],
    [{ kind: 'at', time: '18:00' }, 'at 6 p.m.'],
    [{ kind: 'at', time: '18:30' }, 'at 6:30 p.m.'],
    [{ kind: 'at', time: '12:00' }, 'at 12 p.m.'],
    [{ kind: 'by', time: '00:00' }, 'by 12 a.m.'],
    [{ kind: 'at', time: '09:05' }, 'at 9:05 a.m.'],
  ] as const)('%o → %s', (timeOfDay, expected) => {
    expect(timeLabel(timeOfDay)).toBe(expected)
  })
})

describe('goalSubline', () => {
  it('joins the goal and its aspiration', () => {
    expect(goalSubline(task('Lift', { goalId: 'goal-strong' }))).toBe('Be strong · Be fit')
  })

  it('is the goal alone when it has no aspiration', () => {
    expect(goalSubline(task('Read', { goalId: 'goal-read' }))).toBe('Read more')
  })

  it('is nothing for a task with no goal', () => {
    expect(goalSubline(task('Ballot'))).toBeUndefined()
  })

  it("is the aspiration for a recurring item's task under one with no goal", () => {
    expect(goalSubline(task('Stretch', { recurringItemId: 'rec-stretch', aspiration: fit }))).toBe('Be fit')
  })
})

describe('rowSubline', () => {
  it('is the goal and its aspiration for a session named after its unit (API #71)', () => {
    expect(rowSubline(task('Lifting session', { goalId: 'goal-strong' }))).toBe('Be strong · Be fit')
  })

  it("is only the aspiration for an amount goal's session, which is titled with the goal", () => {
    expect(rowSubline(task('Be strong', { goalId: 'goal-strong' }))).toBe('Be fit')
  })

  it('is nothing for a goal session with no aspiration', () => {
    expect(rowSubline(task('Read more', { goalId: 'goal-read' }))).toBeUndefined()
  })

  it('is the goal and its aspiration for a task titled otherwise', () => {
    expect(rowSubline(task('Buy a belt', { goalId: 'goal-strong', origin: 'byHand' }))).toBe('Be strong · Be fit')
  })

  it('is used for the day list and the bank', () => {
    const session = task('Read more', { goalId: 'goal-read' })

    expect(groupForList(plan([session]))[0].rows[0].subline).toBeUndefined()
    expect(bankRows([{ ...session, plannedDay: null }])[0].subline).toBeUndefined()
  })
})

describe('groupForList', () => {
  it('is one untitled list of every kind of task, timed ones first in time order across kinds', () => {
    const sections = groupForList(
      plan([
        task('Untimed goal', { goalId: 'goal-strong' }),
        task('Trash', { recurringItemId: 'rec-trash', timeOfDay: { kind: 'by', time: '19:00' } }),
        task('Ballot'),
        task('Lift', { goalId: 'goal-strong', timeOfDay: { kind: 'at', time: '09:00' } }),
      ]),
    )

    expect(sections).toHaveLength(1)
    expect(sections[0]).toMatchObject({ label: 'Tasks' })
    expect(sections[0].title).toBeUndefined()
    expect(titles(sections[0].rows)).toEqual(['Lift', 'Trash', 'Untimed goal', 'Ballot'])
  })

  it('names goal work and an aspiration\'s own item, and gives upkeep and loose tasks no subline', () => {
    const [list] = groupForList(
      plan([
        task('Lift', { goalId: 'goal-strong', timeOfDay: { kind: 'at', time: '18:00' } }),
        task('Stretch', { recurringItemId: 'rec-stretch', aspiration: fit, fixedDay: true }),
        task('Trash', { recurringItemId: 'rec-trash' }),
        task('Ballot'),
      ]),
    )

    expect(list.rows.map((row) => [row.task.title, row.subline])).toEqual([
      ['Lift', 'Be strong · Be fit'],
      ['Stretch', 'Be fit'],
      ['Trash', undefined],
      ['Ballot', undefined],
    ])
    expect(list.rows[0].timeLabel).toBe('at 6 p.m.')
    expect(list.rows[1].fixed).toBe(true)
  })

  it('moves done tasks to the bottom, in their order, and back to their place once unticked', () => {
    const tasks = [
      task('Evening', { timeOfDay: { kind: 'at', time: '18:00' } }),
      task('Untimed A'),
      task('Morning', { timeOfDay: { kind: 'by', time: '07:00' }, state: 'done' }),
      task('Untimed B', { state: 'done' }),
    ]

    expect(titles(groupForList(plan(tasks))[0].rows)).toEqual(['Evening', 'Untimed A', 'Morning', 'Untimed B'])

    const unticked = tasks.map((one) => (one.title === 'Morning' ? { ...one, state: 'open' as const } : one))
    expect(titles(groupForList(plan(unticked))[0].rows)).toEqual(['Morning', 'Evening', 'Untimed A', 'Untimed B'])
  })

  it('leaves out tasks that went back to the bank, and is empty with none', () => {
    expect(titles(groupForList(plan([task('Ballot'), task('Lift', { goalId: 'goal-strong', plannedDay: null })]))[0].rows)).toEqual([
      'Ballot',
    ])
    expect(groupForList(plan([task('Lift', { plannedDay: null })]))).toEqual([])
  })
})

describe('fixed-day tasks', () => {
  it('marks rows the week says are fixed to their day, in both views', () => {
    const tasks = [
      task('Trash', { recurringItemId: 'rec-trash', fixedDay: true }),
      task('Laundry', { recurringItemId: 'rec-laundry' }),
      task('Ballot'),
    ]
    const dayPlan = plan(tasks)

    for (const sections of [groupForList(dayPlan), groupByGoal(dayPlan)]) {
      const rows = sections[0].rows
      expect(rows.map((row) => [row.task.title, row.fixed ?? false])).toEqual([
        ['Trash', true],
        ['Laundry', false],
        ['Ballot', false],
      ])
    }
  })
})

describe('a past week\'s tasks (spec 081)', () => {
  const rolled = task('Groceries', { weekOutcome: 'rolledOver' })
  const lapsed = task('Lift', { goalId: 'goal-strong', state: 'lapsed', weekOutcome: 'lapsed' })
  const dropped = task('Ballot', { state: 'dropped', weekOutcome: 'rolledOver' })
  const lateDone = task('Paint', { state: 'done', weekOutcome: 'rolledOver' })

  it('shows every task that ended with the week, whatever its state now, and counts it', () => {
    const dayPlan = plan([rolled, lapsed, dropped, lateDone])

    expect(groupForList(dayPlan).flatMap((section) => section.rows.map((row) => row.task.title))).toEqual([
      'Groceries',
      'Lift',
      'Ballot',
      'Paint',
    ])
    expect(progress(dayPlan)).toEqual({ done: 1, total: 4 })
  })

  it('says how each unfinished one ended, and nothing once it is done', () => {
    expect(outcomeLine(rolled)).toBe('Moved on to the next week · tap if you did it')
    expect(outcomeLine(lapsed)).toBe('Tap if you did it')
    expect(outcomeLine(dropped)).toBe('Moved on to the next week')
    expect(outcomeLine(lateDone)).toBeUndefined()
    expect(outcomeLine(task('In play'))).toBeUndefined()
  })

  it('puts the line on the row, in both views', () => {
    for (const sections of [groupForList(plan([lapsed])), groupByGoal(plan([lapsed]))]) {
      expect(sections[0].rows[0]).toMatchObject({ outcome: 'Tap if you did it' })
    }
    expect(groupForList(plan([lapsed]))[0].rows[0].subline).toBe('Be strong · Be fit')
  })
})

describe('groupByGoal', () => {
  it('starts with Keep life running, then one card per goal by aspiration priority', () => {
    const sections = groupByGoal(
      plan([
        task('Read', { goalId: 'goal-read' }),
        task('Lift', { goalId: 'goal-strong' }),
        task('Build', { goalId: 'goal-proto' }),
        task('Trash', { recurringItemId: 'rec-trash' }),
      ]),
    )

    expect(sections.map((section) => section.title)).toEqual([
      'Keep life running',
      'Prototype · Be a builder',
      'Be strong · Be fit',
      'Read more',
    ])
  })

  it('puts a goal under a retired aspiration last, with goals under none', () => {
    const retired = { id: 'asp-old', name: 'Old', position: null }
    const sections = groupByGoal(
      plan([task('Old', { goalId: 'goal-old', goalLabel: 'Old goal', aspiration: retired }), task('Lift', { goalId: 'goal-strong' })]),
    )

    expect(sections.map((section) => section.title)).toEqual(['Be strong · Be fit', 'Old goal · Old'])
  })

  it("gives an aspiration's recurring items their own card, after that aspiration's goals", () => {
    const sections = groupByGoal(
      plan([
        task('Stretch', { recurringItemId: 'rec-stretch', aspiration: fit }),
        task('Walk', { recurringItemId: 'rec-walk', aspiration: fit }),
        task('Lift', { goalId: 'goal-strong' }),
        task('Build', { goalId: 'goal-proto' }),
        task('Trash', { recurringItemId: 'rec-trash' }),
      ]),
    )

    expect(sections.map((section) => [section.title, titles(section.rows)])).toEqual([
      ['Keep life running', ['Trash']],
      ['Prototype · Be a builder', ['Build']],
      ['Be strong · Be fit', ['Lift']],
      ['Be fit', ['Stretch', 'Walk']],
    ])
    expect(sections[3].rows[0].subline).toBeUndefined()
  })

  it('drops the subline inside goal cards, since the title already says it', () => {
    const [card] = groupByGoal(plan([task('Lift', { goalId: 'goal-strong' })]))

    expect(card.rows[0].subline).toBeUndefined()
  })

  it('leaves out goals with no tasks today', () => {
    const sections = groupByGoal(plan([task('Ballot')]))

    expect(sections.map((section) => section.title)).toEqual(['Keep life running'])
  })

  it('gives each card its own count for the day, ignoring tasks back in the bank', () => {
    const sections = groupByGoal(
      plan([
        task('Lift', { goalId: 'goal-strong', state: 'done' }),
        task('Run', { goalId: 'goal-strong' }),
        task('Stretch', { goalId: 'goal-strong', plannedDay: null }),
        task('Trash', { recurringItemId: 'rec-trash', state: 'done' }),
      ]),
    )

    expect(sections.map((section) => [section.title, section.progress])).toEqual([
      ['Keep life running', { done: 1, total: 1 }],
      ['Be strong · Be fit', { done: 1, total: 2 }],
    ])
  })

  it('moves done tasks to the bottom of each group, keeping the cards in priority order', () => {
    const sections = groupByGoal(
      plan([
        task('Lift', { goalId: 'goal-strong', state: 'done', timeOfDay: { kind: 'at', time: '07:00' } }),
        task('Run', { goalId: 'goal-strong' }),
        task('Build', { goalId: 'goal-proto', state: 'done' }),
        task('Trash', { recurringItemId: 'rec-trash', state: 'done' }),
        task('Ballot'),
      ]),
    )

    expect(sections.map((section) => [section.title, titles(section.rows)])).toEqual([
      ['Keep life running', ['Ballot', 'Trash']],
      ['Prototype · Be a builder', ['Build']],
      ['Be strong · Be fit', ['Run', 'Lift']],
    ])
  })

  it('leaves the count off List sections', () => {
    const sections = groupForList(plan([task('Lift', { goalId: 'goal-strong' })]))

    expect(sections[0].progress).toBeUndefined()
  })
})

describe('waitingLine', () => {
  it('counts the changes waiting to send, one or many', () => {
    expect(waitingLine(1)).toBe('1 change waiting to send')
    expect(waitingLine(3)).toBe('3 changes waiting to send')
  })
})

describe('progress', () => {
  it('counts done over planned and done, ignoring tasks back in the bank', () => {
    const result = progress(
      plan([task('A', { state: 'done' }), task('B'), task('C'), task('D', { plannedDay: null })]),
    )

    expect(result).toEqual({ done: 1, total: 3 })
  })
})

describe('dayHeading', () => {
  it('says Today and the weekday for today', () => {
    expect(dayHeading('2026-11-11', '2026-11-11')).toBe('Today · Wednesday')
    expect(dayHeading('2026-11-15', '2026-11-15')).toBe('Today · Sunday')
  })

  it('gives the weekday and date for any other day', () => {
    expect(dayHeading('2026-11-12', '2026-11-11')).toBe('Thursday · Nov 12')
    expect(dayHeading('2026-11-10', '2026-11-11')).toBe('Tuesday · Nov 10')
    expect(dayHeading('2026-12-01', '2026-11-11')).toBe('Tuesday · Dec 1')
  })

  it('gives a day in another year its year (L3)', () => {
    expect(dayHeading('2027-01-04', '2026-12-30')).toBe('Monday · Jan 4, 2027')
  })
})

describe('bankRows', () => {
  it('lists bank tasks in bank order with time labels and goal sublines', () => {
    const tasks = [
      task('Deadlift', { plannedDay: null, goalId: 'goal-strong' }),
      task('Dentist', { plannedDay: null, timeOfDay: { kind: 'by', time: '17:00' } }),
    ]

    expect(bankRows(tasks)).toEqual([
      { task: tasks[0], subline: 'Be strong · Be fit' },
      { task: tasks[1], timeLabel: 'by 5 p.m.' },
    ])
  })
})
