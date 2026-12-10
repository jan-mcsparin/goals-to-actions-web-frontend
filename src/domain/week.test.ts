import { describe, expect, it } from 'vitest'
import { countTarget } from '../test/goals.ts'
import type { Task, Week, WeekGoal } from '../api/types.ts'
import {
  barSegments,
  countsLine,
  dayBarLabel,
  dayNote,
  nextWeekLinkLabel,
  daySummaries,
  knownDaySummaries,
  pacingLine,
  pickableDays,
  weekBarLabel,
  weekLimits,
  weekNote,
  weekProgress,
  weekRange,
  weekTitle,
  wrapUpLines,
} from './week.ts'
import { aTask } from '../test/tasks.ts'
import { aWeekRead } from '../test/weeks.ts'

const MONDAY = '2026-11-09'
const WEDNESDAY = '2026-11-11'

function task(id: string, plannedDay: string | undefined, fields: Partial<Task> = {}): Task {
  return aTask(id, { week: MONDAY, plannedDay: plannedDay ?? null, ...fields })
}

const fit = { id: 'asp-fit', name: 'Be fit', position: 1 }
const lifting = countTarget('goal-strong', 3, 'lifting sessions')

// A bar on Week as the API sends it: the goal's target that week and how far along it is.
function weekGoal(id: string, label: string, aspiration: WeekGoal['aspiration'], done = 0): WeekGoal {
  const { goalId: _goalId, ...weeklyTarget } = { ...lifting, goalId: id }
  return { id, label, aspiration, weeklyTarget, progress: { done, of: weeklyTarget.sessions } }
}

const strong = weekGoal('goal-strong', 'Be strong', fit)

function week(tasks: Task[], goals: WeekGoal[] = [strong]): Week {
  return aWeekRead({ week: MONDAY, tasks, goals })
}

describe('pacingLine', () => {
  it.each([
    [{ done: 3, plannedAhead: 0, target: 3, daysLeft: 5 }, 'Done for the week'],
    [{ done: 1, plannedAhead: 2, target: 3, daysLeft: 6 }, '6 days left · on pace'],
    [{ done: 1, plannedAhead: 1, target: 3, daysLeft: 6 }, '6 days left · 1 more to plan'],
    [{ done: 0, plannedAhead: 0, target: 3, daysLeft: 1 }, '1 day left · 3 more to plan'],
  ])('%o → %s', (pacing, expected) => {
    expect(pacingLine(pacing)).toBe(expected)
  })
})

describe('weekProgress', () => {
  // Wrapped up mid-week, a closed week still holds today: nothing is left to plan in it.
  it('paces nothing in a closed week, even one that holds today', () => {
    const plan = { ...week([], [weekGoal('goal-strong', 'Be strong', fit, 0)]), status: 'closed' as const, isCurrent: false }

    expect(weekProgress(plan, MONDAY)[0].pacing).toBeUndefined()
  })

  it('says a closed week reached its target', () => {
    const plan = { ...week([], [weekGoal('goal-strong', 'Be strong', fit, 3)]), status: 'closed' as const, isCurrent: false }

    expect(weekProgress(plan, MONDAY)[0].pacing).toBe('Done for the week')
  })

  // Done and the target are the API's (the week's goals); only the pacing is worked out here.
  it("takes the goal's progress from the week and paces against the rest of the week", () => {
    const plan = week(
      [
        task('Lift Mon', MONDAY, { goalId: 'goal-strong', state: 'done' }),
        task('Lift Tue', '2026-11-10', { goalId: 'goal-strong' }),
        task('Lift Wed', WEDNESDAY, { goalId: 'goal-strong' }),
        task('Lift bank', undefined, { goalId: 'goal-strong' }),
      ],
      [weekGoal('goal-strong', 'Be strong', fit, 1)],
    )

    expect(weekProgress(plan, WEDNESDAY)).toEqual([
      { goalId: 'goal-strong', title: 'Be strong · Be fit', done: 1, target: 3, count: '1 of 3', pacing: '5 days left · 1 more to plan' },
    ])
  })

  describe('an amount goal (#32)', () => {
    const miles = { kind: 'amount', sessions: 4, amount: 25, unit: 'miles', effectiveFrom: MONDAY } as const
    const running = (done: number): WeekGoal => ({ ...weekGoal('goal-run', 'Run far', fit), weeklyTarget: miles, progress: { done, of: 25 } })
    const run = (title: string, day: string | undefined, fields: Partial<Task> = {}) => task(title, day, { goalId: 'goal-run', ...fields })

    it('reads the total logged with its unit, and paces by sessions', () => {
      const plan = week([run('Mon', MONDAY, { state: 'done' }), run('Thu', '2026-11-12'), run('Bank', undefined)], [running(14)])

      expect(weekProgress(plan, WEDNESDAY)).toEqual([
        { goalId: 'goal-run', title: 'Run far · Be fit', done: 14, target: 25, count: '14 of 25 miles', pacing: '5 days left · 2 more to plan' },
      ])
    })

    it('is done for the week once the total is reached, with sessions left', () => {
      const plan = week([run('Mon', MONDAY, { state: 'done' }), run('Thu', '2026-11-12')], [running(26)])

      expect(weekProgress(plan, WEDNESDAY)[0].pacing).toBe('Done for the week')
    })

    it('is not done when every session is but the total isn’t', () => {
      const plan = week(['a', 'b', 'c', 'd'].map((id) => run(id, MONDAY, { state: 'done' })), [running(20)])

      expect(weekProgress(plan, WEDNESDAY)[0].pacing).toBe('5 days left · on pace')
    })
  })

  it('shows a goal with a target even when it has no tasks this week', () => {
    expect(weekProgress(week([]), WEDNESDAY)).toEqual([
      { goalId: 'goal-strong', title: 'Be strong · Be fit', done: 0, target: 3, count: '0 of 3', pacing: '5 days left · 3 more to plan' },
    ])
  })

  it('titles a goal with no aspiration by its label alone', () => {
    const [row] = weekProgress(week([], [weekGoal('goal-read', 'Read more', null)]), WEDNESDAY)

    expect(row.title).toBe('Read more')
  })

  it('orders goals by aspiration priority, as the By goal view does; retired and none go last', () => {
    const builder = { id: 'asp-build', name: 'Be a builder', position: 0 }
    const retired = { id: 'asp-old', name: 'Old', position: null }
    const plan = week([], [
      weekGoal('goal-read', 'Read more', null),
      weekGoal('goal-old', 'Old goal', retired),
      strong,
      weekGoal('goal-proto', 'Prototype', builder),
    ])

    expect(weekProgress(plan, WEDNESDAY).map((row) => row.goalId)).toEqual(['goal-proto', 'goal-strong', 'goal-read', 'goal-old'])
  })
})

describe('daySummaries', () => {
  const plan = week([
    task('Lift', MONDAY, { state: 'done' }),
    task('Laundry', MONDAY, { state: 'done' }),
    task('Take out the trash', '2026-11-10', { timeOfDay: { kind: 'by', time: '07:00' }, recurringItemId: 'rec-trash', fixedDay: true }),
    task('Pay rent', '2026-11-10'),
    task('Lift: bench day', WEDNESDAY, { timeOfDay: { kind: 'at', time: '18:00' } }),
    task('Back in the bank', undefined),
    task('In the bank', undefined),
  ])
  const days = daySummaries(plan, WEDNESDAY)

  it('lists Monday to Sunday', () => {
    expect(days.map((day) => day.weekday)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(days.map((day) => day.date)).toEqual([
      '2026-11-09',
      '2026-11-10',
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ])
  })

  it('summarises each day in day order, with time labels', () => {
    expect(days.map((day) => day.summary)).toEqual([
      'Lift · Laundry',
      'Take out the trash by 7 a.m. · Pay rent',
      'Lift: bench day at 6 p.m.',
      'Free day',
      'Free day',
      'Free day',
      'Free day',
    ])
  })

  it("gives each day its counts and cap for the day bar, as the read sends them", () => {
    const counts = { goalSessions: 1, upkeep: 1, added: 1 }
    const marks = [{ day: '2026-11-10', cap: 4, full: false, counts }]

    const tuesday = daySummaries({ ...plan, days: marks }, WEDNESDAY)[1]

    expect(tuesday.fullness).toEqual({ counts, cap: 4 })
    expect(daySummaries(plan, WEDNESDAY)[1].fullness).toBeNull()
  })

  it('marks done days, today and past days', () => {
    expect(days.map((day) => day.allDone)).toEqual([true, false, false, false, false, false, false])
    expect(days.map((day) => day.isToday)).toEqual([false, false, true, false, false, false, false])
    expect(days.map((day) => day.isPast)).toEqual([true, true, false, false, false, false, false])
  })

  it("marks a day full when the week read says so, whatever's on it", () => {
    const marks = [
      { day: '2026-11-10', cap: 3, full: true, counts: null },
      { day: '2026-11-12', cap: 3, full: false, counts: null },
    ]
    const full = daySummaries({ ...plan, days: marks }, WEDNESDAY).map((day) => day.full)
    expect(full).toEqual([false, true, false, false, false, false, false])
  })
})

describe('daySummaries in a closed week that holds today', () => {
  it('marks no day as today: after a wrap-up, today is in the new week', () => {
    const plan = { ...week([]), status: 'closed' as const, isCurrent: false }

    expect(daySummaries(plan, WEDNESDAY).some((day) => day.isToday)).toBe(false)
  })

  it('marks every day past: the week is over, its days after the wrap-up included', () => {
    const plan = { ...week([]), status: 'closed' as const, isCurrent: false }

    expect(daySummaries(plan, WEDNESDAY).every((day) => day.isPast)).toBe(true)
  })
})

describe('daySummaries in a past week', () => {
  it('lists the rows that rolled over or lapsed on their day, not done', () => {
    const plan = week([
      task('groceries', '2026-11-12', { weekOutcome: 'rolledOver' }),
      task('lift', '2026-11-12', { goalId: 'goal-strong', state: 'lapsed', weekOutcome: 'lapsed' }),
    ])

    const thursday = daySummaries(plan, '2026-11-20').find((day) => day.date === '2026-11-12')

    expect(thursday).toMatchObject({ summary: 'groceries · lift', allDone: false })
  })
})

describe('knownDaySummaries', () => {
  const later = aWeekRead({
    week: '2026-12-07',
    status: 'notOpen',
    tasks: [task('Dentist cleaning', '2026-12-12', { week: '2026-12-07', placedByHand: true, timeOfDay: { kind: 'at', time: '15:00' } })],
    occurrences: [{ recurringItemId: 'rec-trash', title: 'Take out the trash', day: '2026-12-08' }],
    checkIns: [{ goalId: 'goal-strong', goalLabel: 'Be strong', milestoneId: 'ms-3', position: 3, of: 4, day: '2026-12-07' }],
    deadlines: [{ goalId: 'goal-garage', goalLabel: 'Clear the garage', day: '2026-12-07' }],
  })

  it("lists each day's tasks, fixed-day items, check-ins and deadlines, in that order", () => {
    const days = knownDaySummaries(later, WEDNESDAY)

    expect(days.map((day) => day.summary)).toEqual([
      'Check in: Be strong · Deadline: Clear the garage',
      'Take out the trash',
      'Nothing set yet',
      'Nothing set yet',
      'Nothing set yet',
      'Dentist cleaning at 3 p.m.',
      'Nothing set yet',
    ])
  })

  it('puts a task before the fixed-day items on its day', () => {
    const both = { ...later, occurrences: [{ recurringItemId: 'rec-trash', title: 'Take out the trash', day: '2026-12-12' }] }

    expect(knownDaySummaries(both, WEDNESDAY)[5].summary).toBe('Dentist cleaning at 3 p.m. · Take out the trash')
  })

  it('never marks a day full or done, and gives it no bar', () => {
    expect(knownDaySummaries(later, WEDNESDAY).every((day) => !day.full && !day.allDone && day.fullness === null)).toBe(true)
  })
})

describe('weekTitle', () => {
  it('names the weeks next to the current one, and any other by its Monday', () => {
    expect(weekTitle('2026-11-23', '2026-11-23', '2026-11-23')).toBe('This week')
    expect(weekTitle('2026-11-16', '2026-11-23', '2026-11-23')).toBe('Last week')
    expect(weekTitle('2026-11-30', '2026-11-23', '2026-11-23')).toBe('Next week')
    expect(weekTitle('2026-12-07', '2026-11-23', '2026-11-23')).toBe('Week of Dec 7')
    expect(weekTitle('2026-11-09', '2026-11-23', '2026-11-23')).toBe('Week of Nov 9')
  })

  it('gives a week in another year its year (L3)', () => {
    expect(weekTitle('2027-01-11', '2026-12-28', '2026-12-30')).toBe('Week of Jan 11, 2027')
    expect(weekTitle('2026-12-14', '2027-01-04', '2027-01-05')).toBe('Week of Dec 14, 2026')
  })
})

describe('weekLimits', () => {
  it('goes back to the first week with rows and forward 12 weeks', () => {
    expect(weekLimits('2026-11-23', '2026-10-05')).toEqual({ first: '2026-10-05', last: '2027-02-15' })
  })

  it('stays on the current week going back when there are no rows, or none before it', () => {
    expect(weekLimits('2026-11-23', null).first).toBe('2026-11-23')
    expect(weekLimits('2026-11-23', '2026-11-30').first).toBe('2026-11-23')
  })
})

describe('countsLine', () => {
  it('words the three counts', () => {
    expect(countsLine({ goalSessions: 8, goals: 3, upkeep: 5, added: 2 }).map((part) => part.text)).toEqual([
      '8 for 3 goals',
      '5 upkeep',
      '2 added',
    ])
  })

  it('says one goal in the singular, and no sessions as "0 for goals"', () => {
    expect(countsLine({ goalSessions: 2, goals: 1, upkeep: 0, added: 0 })[0].text).toBe('2 for 1 goal')
    expect(countsLine({ goalSessions: 0, goals: 0, upkeep: 0, added: 0 })[0].text).toBe('0 for goals')
  })

  it('says "for goals" when the goal work is all recurring items under an aspiration', () => {
    expect(countsLine({ goalSessions: 3, goals: 0, upkeep: 1, added: 0 })[0].text).toBe('3 for goals')
  })
})

describe('barSegments', () => {
  it('gives each origin its share of the bar, against the number given', () => {
    expect(barSegments({ goalSessions: 5, upkeep: 10, added: 0 }, 25)).toEqual([
      { origin: 'goalSessions', share: 0.2 },
      { origin: 'upkeep', share: 0.4 },
      { origin: 'added', share: 0 },
    ])
  })

  it('fills the bar and no more past it', () => {
    const shares = barSegments({ goalSessions: 20, upkeep: 15, added: 5 }, 25).map((segment) => segment.share)

    expect(shares).toEqual([0.5, 0.375, 0.125])
  })
})

describe('bar labels', () => {
  it('reads a week against a typical week, and a day against its cap', () => {
    expect(weekBarLabel({ goalSessions: 8, goals: 3, upkeep: 6, added: 2 })).toBe('About 16 things, against a typical week of 25')
    expect(weekBarLabel({ goalSessions: 0, goals: 0, upkeep: 1, added: 0 })).toBe('About 1 thing, against a typical week of 25')
    expect(dayBarLabel({ goalSessions: 1, upkeep: 1, added: 1 }, 4)).toBe('3 of 4 for a day')
  })
})

describe('weekRange', () => {
  it.each([
    ['2026-11-09', 'Nov 9–15'],
    ['2026-11-30', 'Nov 30–Dec 6'],
    ['2026-12-28', 'Dec 28–Jan 3, 2027'],
  ])('%s → %s', (weekOf, expected) => {
    expect(weekRange(weekOf, '2026-11-23')).toBe(expected)
  })
})

describe('pickableDays', () => {
  it('offers today and the later days of the week', () => {
    expect(pickableDays(MONDAY, WEDNESDAY)).toEqual([
      { date: '2026-11-11', label: 'Today' },
      { date: '2026-11-12', label: 'Thursday' },
      { date: '2026-11-13', label: 'Friday' },
      { date: '2026-11-14', label: 'Saturday' },
      { date: '2026-11-15', label: 'Sunday' },
    ])
  })

  it('offers only Sunday on a Sunday', () => {
    expect(pickableDays(MONDAY, '2026-11-15')).toEqual([{ date: '2026-11-15', label: 'Today' }])
  })
})

describe('wrapUpLines (spec 118, d5)', () => {
  // What carries over is the API's (atClose): tasks you added and fixed-day items alike.
  it('says how the week went, what moves to next week and what lapses', () => {
    const plan = week([
      task('mow', undefined, { atClose: 'carriesOver' }),
      task('lift', '2026-11-12', { atClose: 'ends' }),
      task('call', '2026-11-13', { atClose: 'carriesOver' }),
      task('run', undefined, { atClose: 'ends' }),
      task('done', '2026-11-10', { state: 'done', atClose: null }),
    ])

    expect(wrapUpLines(plan)).toEqual([
      '1 of 5 done this week.',
      "2 unfinished things move to next week's bank. 2 sessions and recurring tasks just lapse; next week has its own.",
    ])
  })

  it('words one of each in the singular, and leaves out what has none', () => {
    expect(wrapUpLines(week([task('mow', undefined, { atClose: 'carriesOver' })]))[1]).toBe(
      "1 unfinished thing moves to next week's bank.",
    )
    expect(wrapUpLines(week([task('lift', '2026-11-12', { atClose: 'ends' })]))[1]).toBe(
      '1 session or recurring task just lapses; next week has its own.',
    )
  })

  it('counts the week as it is: a task ticked since the read is done, not carried or lapsed', () => {
    const ticked = task('lift', '2026-11-12', { state: 'done', atClose: 'ends' })

    expect(wrapUpLines(week([ticked]))).toEqual(['1 of 1 done this week.', 'Everything is done. Nothing to carry over.'])
  })

  it('says only that nothing carries over when the week had nothing in it', () => {
    expect(wrapUpLines(week([]))).toEqual(['Nothing to carry over.'])
    expect(wrapUpLines(week([task('gone', '2026-11-11', { state: 'dropped', atClose: null })]))).toEqual(['Nothing to carry over.'])
  })

  it('leaves out dropped tasks', () => {
    const plan = week([task('done', '2026-11-10', { state: 'done' }), task('gone', '2026-11-11', { state: 'dropped', atClose: null })])

    expect(wrapUpLines(plan)[0]).toBe('1 of 1 done this week.')
  })
})

describe('planning next week (spec 118)', () => {
  const NEXT = '2026-11-16'
  const LATER = '2026-11-23'

  it('links to next week by what it still needs: planning, or nothing', () => {
    expect(nextWeekLinkLabel(false)).toBe('Plan next week')
    expect(nextWeekLinkLabel(true)).toBe('Next week')
  })

  it('offers to plan next week before it is, saying it is planned when it starts otherwise', () => {
    expect(weekNote(aWeekRead({ week: NEXT, status: 'notOpen' }), MONDAY, MONDAY)).toEqual({
      text: "Only what's set to a day shows here so far. Plan it whenever you like, today included; if you don't, it's planned when the week starts.",
      canPlan: true,
    })
  })

  it('says when next week was planned, and what happens to what you added this week', () => {
    expect(weekNote(aWeekRead({ week: NEXT, status: 'open', plannedOn: '2026-11-14' }), MONDAY, MONDAY)).toEqual({
      text: "Planned Saturday, Nov 14. Move anything you like. Anything you added that's still undone this week joins the bank when the week turns.",
      canPlan: false,
    })
  })

  it('gives the planned day its year when it is in another year (L3)', () => {
    const planned = weekNote(aWeekRead({ week: '2027-01-04', status: 'open', plannedOn: '2026-12-31' }), '2026-12-28', '2027-01-01')
    expect(planned?.text.startsWith('Planned Thursday, Dec 31, 2026. ')).toBe(true)
  })

  it("offers no planning for a later week, only what's set so far", () => {
    expect(weekNote(aWeekRead({ week: LATER, status: 'notOpen' }), MONDAY, MONDAY)).toEqual({
      text: "Only what's set to a day shows here so far. Recurring work is placed when that week is planned, or when it starts.",
      canPlan: false,
    })
  })

  it('has no note for this week or a past one', () => {
    expect(weekNote(aWeekRead({ week: MONDAY }), MONDAY, MONDAY)).toBeUndefined()
    expect(weekNote(aWeekRead({ week: '2026-11-02', status: 'closed' }), MONDAY, MONDAY)).toBeUndefined()
  })

  it("words a day of next week before and after planning, and a day of a later week", () => {
    expect(dayNote(aWeekRead({ week: NEXT, status: 'notOpen' }), MONDAY)).toBe(
      "Only what's set so far. Recurring work is placed when you plan next week, or when it starts.",
    )
    expect(dayNote(aWeekRead({ week: NEXT, status: 'open', plannedOn: '2026-11-14' }), MONDAY)).toBe(
      'Next week is planned. Move anything you like.',
    )
    expect(dayNote(aWeekRead({ week: LATER, status: 'notOpen' }), MONDAY)).toBe(
      "Only what's set so far. Recurring work is placed when that week is planned, or when it starts.",
    )
    expect(dayNote(aWeekRead({ week: MONDAY }), MONDAY)).toBeUndefined()
  })
})

describe('a week with leftover days after a Thursday wrap-up (spec 118)', () => {
  const NEW_WEEK = '2026-11-16'
  const THURSDAY = '2026-11-12'
  const dates = ['2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']
  const plan = aWeekRead({
    week: NEW_WEEK,
    days: dates.map((day) => ({ day, cap: 4, full: false, counts: null })),
    tasks: [aTask('call', { week: NEW_WEEK, plannedDay: '2026-11-14', placedByHand: true })],
  })

  it('lists every day from the wrap-up day, a leftover day with its date', () => {
    const days = daySummaries(plan, '2026-11-13')

    expect(days.map((day) => day.weekday)).toEqual(['Thu 12', 'Fri 13', 'Sat 14', 'Sun 15', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(days[0]).toMatchObject({ isPast: true })
    expect(days[2].summary).toBe('call')
  })

  it('counts days left from today to Sunday', () => {
    expect(weekProgress({ ...plan, goals: [strong] }, THURSDAY)[0].pacing).toMatch(/^11 days left/)
  })

  it('offers today and the days after it, leftover ones dated', () => {
    expect(pickableDays(NEW_WEEK, '2026-11-14', THURSDAY).slice(0, 3)).toEqual([
      { date: '2026-11-14', label: 'Today' },
      { date: '2026-11-15', label: 'Sunday, Nov 15' },
      { date: '2026-11-16', label: 'Monday' },
    ])
  })

  it('gives its range from the wrap-up day', () => {
    expect(weekRange(NEW_WEEK, THURSDAY, THURSDAY)).toBe('Nov 12–22')
    expect(weekRange('2026-11-30', THURSDAY, '2026-11-26')).toBe('Nov 26–Dec 6')
  })
})
