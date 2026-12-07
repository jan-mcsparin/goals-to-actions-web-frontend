import { describe, expect, it } from 'vitest'
import { countTarget, GOAL_DEFAULTS } from '../test/goals.ts'
import { aTask } from '../test/tasks.ts'
import type { AspirationRef, Goal, GoalDetail, Milestone, MilestoneStatus, WeeklyTarget } from '../api/types.ts'
import {
  achievementLine,
  milestoneDateNote,
  backLabel,
  showsAspirationLink,
  canCondense,
  condenseTimeline,
  goalPage,
  hitLine,
  parsedMilestone,
  parsedReopen,
  parsedTarget,
  pushedDates,
  reopenDraft,
  showAllLabel,
  shownRowKey,
  targetDraft,
  weekLabel,
  withCheckIn,
  withMilestone,
  withReopened,
  withSavedTarget,
  withTarget,
  type CurrentPage,
  type EndedPage,
  type MilestoneRow,
  type ReachedPage,
} from './goalDetail.ts'

// Wednesday 11 Nov 2026.
const TODAY = '2026-11-11'

const { goalId: _goalId, ...TARGET } = countTarget('strong', 3, 'lifting sessions')

function goal(extra: Partial<Goal> = {}): Goal {
  return {
    ...GOAL_DEFAULTS,
    weeklyTarget: TARGET,
    id: 'strong',
    label: 'Be strong',
    measurableLine: 'Bench 175, squat 350, deadlift 400',
    type: 'building',
    baseline: 'Bench 145, squat 275, deadlift 315',
    status: 'active',
    startDate: '2026-10-05',
    aspirationId: 'fit',
    ...extra,
  }
}

const BE_FIT: AspirationRef = { id: 'fit', name: 'Be fit' }

// A milestone as a fixture gives it: its check-in day, if any, stands in for
// the check-in record the page's Latest is read from.
type FixtureMilestone = Pick<Milestone, 'id' | 'measurableLine' | 'status'> & {
  targetDate?: string
  result?: string
  checkedInOn?: string
}

function milestone(id: string, status: MilestoneStatus, extra: Partial<FixtureMilestone> = {}): FixtureMilestone {
  return { id, measurableLine: `Line ${id}`, status, ...extra }
}

type DetailParts = Partial<Omit<GoalDetail, 'milestones'>> & {
  milestones?: FixtureMilestone[]
  weeklyTarget?: WeeklyTarget | null // the goal's, as the page's own field once was
}

// The API's page for these milestones: numbered, with progress (a reached
// goal complete) and Latest worked out as the API does, unless given.
function detail({ weeklyTarget, milestones = DEFAULT_MILESTONES, ...extra }: DetailParts = {}): GoalDetail {
  const shown = extra.goal ?? goal()
  const of = milestones.length + 1
  const hit = shown.status === 'reached' ? of : milestones.filter((row) => row.status === 'hit').length
  const latest = milestones
    .filter((row) => row.result && row.checkedInOn)
    .reduce<FixtureMilestone | undefined>((newest, row) => (!newest || row.checkedInOn! >= newest.checkedInOn! ? row : newest), undefined)
  return {
    goal: weeklyTarget === undefined ? shown : { ...shown, weeklyTarget },
    milestones: milestones.map(({ checkedInOn: _day, ...row }, index) => ({
      ...row,
      position: index + 1,
      targetDate: row.targetDate ?? null,
      result: row.status === 'upcoming' ? null : (row.result ?? null),
    })),
    progress: { hit, of },
    weekProgress: null,
    sessionsThisWeek: null,
    steps: [],
    latest: latest ? { result: latest.result!, checkedInOn: latest.checkedInOn! } : null,
    quitRecord: null,
    ...extra,
    aspiration: 'aspiration' in extra ? (extra.aspiration ?? null) : BE_FIT,
  }
}

const DEFAULT_MILESTONES = [
  milestone('m1', 'hit', { result: 'Bench 150, squat 290, deadlift 330', targetDate: '2026-11-02', checkedInOn: '2026-11-02' }),
  milestone('m2', 'upcoming', { targetDate: '2026-11-30' }),
  milestone('m3', 'upcoming'),
]

function current(input: GoalDetail): CurrentPage {
  const page = goalPage(input, TODAY)
  if (page.kind !== 'current') throw new Error(`expected a current page, got ${page.kind}`)
  return page
}

function milestoneRows(page: CurrentPage | ReachedPage | EndedPage): MilestoneRow[] {
  return page.timeline!.rows.filter((row): row is MilestoneRow => row.kind === 'milestone')
}

describe('weekLabel', () => {
  it('counts the week the goal starts in as Wk 1', () => {
    expect(weekLabel('2026-10-05', '2026-10-05')).toBe('Wk 1 · Oct 5')
    expect(weekLabel('2026-10-05', '2026-10-11')).toBe('Wk 1 · Oct 11')
    expect(weekLabel('2026-10-05', '2026-11-30')).toBe('Wk 9 · Nov 30')
    expect(weekLabel('2026-10-05', '2026-12-07')).toBe('Wk 10 · Dec 7')
  })

  it('counts by Monday-start weeks when the goal starts mid-week', () => {
    expect(weekLabel('2026-10-08', '2026-10-12')).toBe('Wk 2 · Oct 12')
  })

  it('says No date without one', () => {
    expect(weekLabel('2026-10-05', undefined)).toBe('No date')
  })
})

describe('goalPage header', () => {
  it('has the label, measurable line, type and aspiration link', () => {
    expect(current(detail()).header).toEqual({
      goalId: 'strong',
      label: 'Be strong',
      measurableLine: 'Bench 175, squat 350, deadlift 400',
      kindLine: 'Building',
      aspiration: { aspirationId: 'fit', name: 'Be fit' },
    })
  })

  it('names each type, marks a paused goal and leaves out a missing aspiration', () => {
    const header = current(detail({ goal: goal({ type: 'quitting', status: 'paused' }), aspiration: undefined })).header

    expect(header.kindLine).toBe('Quitting · Paused')
    expect(header.aspiration).toBeUndefined()
    expect(current(detail({ goal: goal({ type: 'oneOff' }) })).header.kindLine).toBe('One-off')
  })
})

describe('goalPage started and latest', () => {
  it('shows the baseline and the most recent result with its date', () => {
    expect(current(detail()).started).toEqual({
      startedAt: 'Started at: Bench 145, squat 275, deadlift 315',
      latest: 'Latest: Bench 150, squat 290, deadlift 330 · Nov 2',
    })
  })

  it('takes the latest check-in, not-yet results included', () => {
    const page = current(
      detail({
        milestones: [
          milestone('m1', 'hit', { result: 'First', checkedInOn: '2026-11-02' }),
          milestone('m2', 'notYet', { result: 'Second', checkedInOn: '2026-11-08' }),
        ],
      }),
    )

    expect(page.started?.latest).toBe('Latest: Second · Nov 8')
  })

  it('leaves out Latest with no results, and Started at with no baseline', () => {
    expect(current(detail({ milestones: [] })).started).toEqual({ startedAt: 'Started at: Bench 145, squat 275, deadlift 315' })
    expect(current(detail({ goal: goal({ baseline: null }) })).started).toEqual({
      latest: 'Latest: Bench 150, squat 290, deadlift 330 · Nov 2',
    })
    expect(current(detail({ goal: goal({ baseline: null }), milestones: [] })).started).toBeUndefined()
  })
})

describe('goalPage timeline', () => {
  it('runs from Start through each milestone to the Goal', () => {
    const timeline = current(detail()).timeline!

    expect(timeline.heading).toBe('Milestones')
    expect(timeline.count).toBe('1 of 4 hit')
    expect(timeline.rows.map((row) => row.kind)).toEqual(['start', 'milestone', 'milestone', 'milestone', 'goal'])
    expect(timeline.rows[0]).toEqual({ kind: 'start', when: 'Oct 5', baseline: 'Bench 145, squat 275, deadlift 315' })
    expect(timeline.rows.at(-1)).toEqual({
      kind: 'goal',
      measurableLine: 'Bench 175, squat 350, deadlift 400',
      detail: 'Goal',
      status: 'upcoming',
      next: false,
    })
  })

  it('words each status: hit with its result, a not-yet Next as "Not yet · Next", the goal Reached', () => {
    const milestones = [milestone('m1', 'hit', { result: 'Bench 150' }), milestone('m2', 'hit'), milestone('m3', 'notYet', { result: 'Bench 152' }), milestone('m4', 'upcoming')]
    const rows = milestoneRows(current(detail({ milestones })))
    const ended = milestoneRows(goalPage(detail({ goal: goal({ status: 'ended', endedOn: '2026-11-10' }), milestones }), TODAY))
    const reached = goalPage(detail({ goal: goal({ status: 'reached', endedOn: '2026-11-10', deadline: '2027-03-01' }) }), TODAY)

    expect(rows.map((row) => row.statusLine)).toEqual(['Hit · Bench 150', 'Hit', 'Not yet · Next', undefined])
    expect(ended[2].statusLine).toBe('Not yet · Bench 152')
    expect(reached.timeline!.rows.at(-1)).toMatchObject({ detail: 'Goal · Wk 22 · Mar 1', statusLine: 'Reached' })
  })

  it('gives each milestone its line, when, status and result', () => {
    const [first, second, third] = milestoneRows(current(detail()))

    expect(first).toMatchObject({ milestoneId: 'm1', measurableLine: 'Line m1', when: 'Wk 5 · Nov 2', status: 'hit', result: 'Bench 150, squat 290, deadlift 330' })
    expect(second).toMatchObject({ when: 'Wk 9 · Nov 30', status: 'upcoming' })
    expect(third).toMatchObject({ when: 'No date', status: 'upcoming' })
  })

  it('marks the first milestone that is not hit as Next, and only it can be checked in', () => {
    const rows = milestoneRows(current(detail()))

    expect(rows.map((row) => row.next)).toEqual([false, true, false])
    expect(rows.map((row) => row.checkable)).toEqual([false, true, false])
  })

  it('keeps a not-yet milestone as Next', () => {
    const rows = milestoneRows(
      current(detail({ milestones: [milestone('m1', 'hit'), milestone('m2', 'notYet', { result: 'Close' }), milestone('m3', 'upcoming')] })),
    )

    expect(rows.map((row) => row.next)).toEqual([false, true, false])
    expect(rows[1]).toMatchObject({ status: 'notYet', result: 'Close' })
  })

  it('makes the Goal row Next once every milestone is hit, and with none', () => {
    const allHit = current(detail({ milestones: [milestone('m1', 'hit')] }))
    const none = current(detail({ milestones: [] }))

    expect(allHit.timeline!.rows.at(-1)).toMatchObject({ kind: 'goal', next: true })
    expect(none.timeline!.rows.map((row) => row.kind)).toEqual(['start', 'goal'])
    expect(none.timeline!.count).toBe('0 of 1 hit')
  })

  it('gives the Goal row its deadline', () => {
    const timeline = current(detail({ goal: goal({ deadline: '2027-03-01' }) })).timeline!

    expect(timeline.rows.at(-1)).toMatchObject({ detail: 'Goal · Wk 22 · Mar 1' })
    expect(current(detail({ goal: goal({ deadline: '2027-03-01' }) })).dateRange).toEqual({ min: '2026-10-05', max: '2027-03-01' })
    expect(current(detail()).dateRange).toEqual({ min: '2026-10-05' })
  })

  it('lets a paused goal be checked in, but not a reached or ended one', () => {
    expect(milestoneRows(current(detail({ goal: goal({ status: 'paused' }) })))[1].checkable).toBe(true)
    for (const status of ['reached', 'ended'] as const) {
      const page = goalPage(detail({ goal: goal({ status, endedOn: '2026-11-10' }) }), TODAY)
      expect(page.timeline!.rows.some((row) => row.kind === 'milestone' && row.checkable)).toBe(false)
      expect(page.timeline!.rows.some((row) => row.kind !== 'start' && row.next)).toBe(false)
    }
  })

  it('counts a reached goal complete: milestones never checked in were passed on the way', () => {
    const page = goalPage(detail({ goal: goal({ status: 'reached', endedOn: '2026-11-10' }) }), TODAY)

    expect(page.timeline!.count).toBe('4 of 4 hit')
    expect(page.timeline!.rows.at(-1)).toMatchObject({ kind: 'goal', status: 'hit' })
    expect(milestoneRows(page).map((row) => [row.status, row.statusLine, row.passed])).toEqual([
      ['hit', 'Hit · Bench 150, squat 290, deadlift 330', false],
      ['upcoming', 'Passed on the way', true],
      ['upcoming', 'Passed on the way', true],
    ])
  })

  it('passes nothing on a goal that is still going or ended for now', () => {
    for (const status of ['active', 'ended'] as const) {
      const page = goalPage(detail({ goal: goal({ status, endedOn: '2026-11-10' }) }), TODAY)
      expect(milestoneRows(page).some((row) => row.passed)).toBe(false)
    }
  })
})

describe("goalPage, a one-off goal's steps (spec 031)", () => {
  const steps = [
    aTask('s1', { title: 'Empty the left wall', state: 'done', goalId: 'strong', plannedDay: '2026-11-03' }),
    aTask('s2', { title: 'Haul boxes to the dump', goalId: 'strong', plannedDay: '2026-11-13' }),
    aTask('s3', { title: 'Put up the shelves', goalId: 'strong', week: null }),
  ]
  const oneOff = (extra: Partial<Goal> = {}) => detail({ goal: goal({ type: 'oneOff', baseline: null, ...extra }), milestones: [], steps })

  it('lists the steps with their count in place of the timeline, Next check-in and Not yet', () => {
    const page = current(oneOff())

    expect(page.steps).toMatchObject({ count: '1 of 3 done', canTick: true })
    expect(page.steps?.rows.map((row) => [row.title, row.done, row.line])).toEqual([
      ['Empty the left wall', true, 'Done'],
      ['Haul boxes to the dump', false, 'Fri, Nov 13'],
      ['Put up the shelves', false, 'Not in a week yet'],
    ])
    expect(page.timeline).toBeUndefined()
    expect(page.nextCheckIn).toBeUndefined()
    expect(page.notYet).toBeUndefined()
  })

  it('shows a paused, reached or ended goal’s steps read-only', () => {
    expect(current(oneOff({ status: 'paused' })).steps?.canTick).toBe(false)
    for (const status of ['reached', 'ended'] as const) {
      const page = goalPage(oneOff({ status, endedOn: '2026-11-10' }), TODAY)
      expect(page.steps?.canTick).toBe(false)
      expect(page.timeline).toBeUndefined()
    }
  })

  it('gives building and quitting goals no steps', () => {
    expect(current(detail()).steps).toBeUndefined()
    expect(current(detail({ goal: goal({ type: 'quitting' }) })).steps).toBeUndefined()
  })
})

describe('goalPage target', () => {
  it('shows a building goal’s target, or invites setting one', () => {
    expect(current(detail()).target).toEqual({ kind: 'weekly', line: '3 lifting sessions', action: 'Edit' })
    expect(current(detail({ weeklyTarget: null })).target).toEqual({ kind: 'weekly', line: 'No weekly target yet', action: 'Set' })
  })

  it('reads an amount target over its sessions', () => {
    const miles = { kind: 'amount', sessions: 4, amount: 25, unit: 'miles', effectiveFrom: '2026-10-05' } as const

    expect(current(detail({ weeklyTarget: miles })).target).toEqual({ kind: 'weekly', line: '25 miles over 4 sessions', action: 'Edit' })
  })

  it("adds this week's progress, by count or by amount", () => {
    const miles = { kind: 'amount', sessions: 4, amount: 25, unit: 'miles', effectiveFrom: '2026-10-05' } as const

    expect(current(detail({ weekProgress: { done: 2, of: 3 } })).target).toMatchObject({ week: 'This week: 2 of 3 lifting sessions' })
    expect(current(detail({ weeklyTarget: miles, weekProgress: { done: 14, of: 25 } })).target).toMatchObject({
      week: 'This week: 14 of 25 miles',
    })
  })

  it('says how many sessions fit when the target came mid-week', () => {
    const miles = { kind: 'amount', sessions: 4, amount: 25, unit: 'miles', effectiveFrom: '2026-10-05' } as const

    expect(current(detail({ weekProgress: { done: 0, of: 3 }, sessionsThisWeek: 2 })).target).toMatchObject({
      week: "This week: 0 of 3 lifting sessions · 2 fit in what's left",
    })
    expect(current(detail({ weekProgress: { done: 0, of: 3 }, sessionsThisWeek: 1 })).target).toMatchObject({
      week: "This week: 0 of 3 lifting sessions · 1 fits in what's left",
    })
    expect(current(detail({ weeklyTarget: miles, weekProgress: { done: 0, of: 25 }, sessionsThisWeek: 2 })).target).toMatchObject({
      week: "This week: 0 of 25 miles · 2 sessions fit in what's left",
    })
    expect(current(detail({ weekProgress: { done: 0, of: 3 }, sessionsThisWeek: 3 })).target).toMatchObject({
      week: 'This week: 0 of 3 lifting sessions',
    })
  })

  it("says nothing of what fits while the latest target waits for next week: this week's count is against another", () => {
    const fromNextWeek = { ...TARGET, sessions: 5, effectiveFrom: '2026-11-16' }

    expect(current(detail({ weeklyTarget: fromNextWeek, weekProgress: { done: 0, of: 3 }, sessionsThisWeek: 3 })).target).toMatchObject({
      week: 'This week: 0 of 3',
    })
  })

  it('has no week line without progress this week', () => {
    expect(current(detail()).target).not.toHaveProperty('week')
  })

  it("leaves the unit off while the latest target waits for next week: this week's is another", () => {
    const fromNextWeek = { ...TARGET, unit: 'gym visits', effectiveFrom: '2026-11-16' }

    expect(current(detail({ weeklyTarget: fromNextWeek, weekProgress: { done: 2, of: 3 } })).target).toMatchObject({
      week: 'This week: 2 of 3',
    })
  })

  it('shows a one-off goal’s deadline, if any, and when a quitting goal started', () => {
    expect(current(detail({ goal: goal({ type: 'oneOff', deadline: '2026-12-04' }) })).target).toEqual({ kind: 'note', line: 'Deadline: Dec 4' })
    expect(current(detail({ goal: goal({ type: 'oneOff' }) })).target).toBeUndefined()
    expect(current(detail({ goal: goal({ type: 'quitting' }) })).target).toEqual({ kind: 'note', line: 'Since Oct 5' })
  })

  it("shows a quitting goal's record in place of when it started", () => {
    const quitRecord = {
      days: [
        { goalId: 'g1', day: '2026-11-11', held: true, urge: 'low' as const },
        { goalId: 'g1', day: '2026-11-10', held: null, urge: null },
      ],
      heldRun: 12,
      unknownInRun: 2,
    }
    const page = current(detail({ goal: goal({ type: 'quitting' }), quitRecord }))

    expect(page.target).toBeUndefined()
    expect(page.record?.runLine).toBe('12 days held · 2 not answered')
    expect(page.record?.days.map((row) => [row.dayLabel, row.answerLabel, row.urgeLabel])).toEqual([
      ['Today', 'Held', 'Low urge'],
      ['Yesterday', '–', undefined],
    ])
    expect(current(detail()).record).toBeUndefined()
  })
})

describe('goalPage next check-in', () => {
  it('names Next and when it is due', () => {
    expect(current(detail()).nextCheckIn).toEqual({ milestoneId: 'm2', measurableLine: 'Line m2', when: 'Wk 9 · Nov 30' })
  })

  it('says whenever you choose without a date, with no change once the date has passed', () => {
    const undated = current(detail({ milestones: [milestone('m1', 'upcoming')] }))
    const passed = current(detail({ milestones: [milestone('m1', 'notYet', { targetDate: '2026-11-08' })] }))

    expect(undated.nextCheckIn!.when).toBe('Whenever you choose')
    expect(passed.nextCheckIn!.when).toBe('Wk 5 · Nov 8')
  })

  it('points at the goal once every milestone is hit', () => {
    expect(current(detail({ milestones: [], goal: goal({ deadline: '2027-03-01' }) })).nextCheckIn).toEqual({
      measurableLine: 'Bench 175, squat 350, deadlift 400',
      when: 'Mar 1',
    })
    expect(current(detail({ milestones: [] })).nextCheckIn!.when).toBe('Whenever you choose')
  })
})

describe('goalPage not-yet card', () => {
  it('leads with the baseline, then the result, for the first not-yet milestone', () => {
    const page = current(
      detail({ milestones: [milestone('m1', 'notYet', { result: 'Bench 150, squat 295, deadlift 340', targetDate: '2026-11-08' })] }),
    )

    expect(page.notYet).toEqual({
      milestoneId: 'm1',
      measurableLine: 'Line m1',
      targetDate: '2026-11-08',
      progress: 'You started at bench 145, squat 275, deadlift 315. Now: bench 150, squat 295, deadlift 340.',
    })
  })

  it('leaves out an empty part, and is absent with nothing not yet', () => {
    const noResult = current(detail({ milestones: [milestone('m1', 'notYet')] }))
    const noBaseline = current(detail({ goal: goal({ baseline: null }), milestones: [milestone('m1', 'notYet', { result: 'Bench 150' })] }))
    const neither = current(detail({ goal: goal({ baseline: null }), milestones: [milestone('m1', 'notYet')] }))

    expect(noResult.notYet?.progress).toBe('You started at bench 145, squat 275, deadlift 315.')
    expect(noBaseline.notYet?.progress).toBe('Now: bench 150.')
    expect(neither.notYet?.progress).toBeUndefined()
    expect(current(detail()).notYet).toBeUndefined()
  })
})

describe('goalPage slipped card (spec 036)', () => {
  it('asks on an active goal whose deadline has passed, of any type, saying when it was', () => {
    for (const type of ['building', 'quitting', 'oneOff'] as const) {
      const page = current(detail({ goal: goal({ type, deadline: '2026-11-06', slipped: true }) }))

      expect(page.slipped).toEqual({ line: 'The deadline was Fri, Nov 6.' })
    }
  })

  it('is absent when the API says the goal hasn’t slipped: due today or later, no deadline, or paused', () => {
    expect(current(detail({ goal: goal({ deadline: '2026-11-11', slipped: false }) })).slipped).toBeUndefined()
    expect(current(detail({ goal: goal({ deadline: null, slipped: false }) })).slipped).toBeUndefined()
    expect(current(detail({ goal: goal({ status: 'paused', deadline: '2026-11-06', slipped: false }) })).slipped).toBeUndefined()
  })

  it('is never on a reached or ended page', () => {
    const ended = goalPage(detail({ goal: goal({ status: 'ended', endedOn: '2026-11-10', deadline: '2026-11-06' }) }), '2026-11-11')

    expect(ended).not.toHaveProperty('slipped')
  })
})

describe('goalPage reached and ended', () => {
  it('reads Reached with the date and what’s next for its aspiration', () => {
    const page = goalPage(detail({ goal: goal({ status: 'reached', endedOn: '2026-11-10' }) }), TODAY)

    expect(page).toMatchObject({ kind: 'reached', reachedLine: 'Reached Nov 10', whatsNext: 'What’s next for Be fit?' })
    const lastYear = goalPage(detail({ goal: goal({ status: 'reached', endedOn: '2025-09-15' }), aspiration: undefined }), TODAY)
    expect(lastYear).toMatchObject({ reachedLine: 'Reached Sep 15, 2025' })
    expect(lastYear).not.toHaveProperty('whatsNext')
  })

  it('offers to keep a building goal’s practice going, under its aspiration if it has one', () => {
    const page = goalPage(detail({ goal: goal({ status: 'reached', endedOn: '2026-11-10' }) }), TODAY)

    expect(page).toMatchObject({ keepGoing: { name: 'Be strong', fromGoalId: 'strong', aspirationId: 'fit' } })
    const noAspiration = goalPage(detail({ goal: goal({ status: 'reached', endedOn: '2026-11-10' }), aspiration: undefined }), TODAY)
    expect(noAspiration).toMatchObject({ keepGoing: { name: 'Be strong', fromGoalId: 'strong' } })
    expect((noAspiration as ReachedPage).keepGoing).not.toHaveProperty('aspirationId')
  })

  it.each(['quitting', 'oneOff'] as const)('offers no recurring item for a reached %s goal', (type) => {
    const page = goalPage(detail({ goal: goal({ type, status: 'reached', endedOn: '2026-11-10' }) }), TODAY)

    expect(page).not.toHaveProperty('keepGoing')
  })

  it('reads Not yet with what was achieved when ended', () => {
    const page = goalPage(detail({ goal: goal({ status: 'ended', endedOn: '2026-11-10' }) }), TODAY)

    expect(page).toMatchObject({ kind: 'ended', achievement: '1 of 4 milestones hit' })
    expect((page as EndedPage).started?.startedAt).toBe('Started at: Bench 145, squat 275, deadlift 315')
  })

  it('fails loudly on a reached goal with no end date', () => {
    expect(() => goalPage(detail({ goal: goal({ status: 'reached' }) }), TODAY)).toThrow()
  })
})

describe('achievementLine', () => {
  it('counts milestones hit, or the steps done as listed', () => {
    expect(achievementLine(detail())).toBe('1 of 4 milestones hit')
    const steps = [aTask('s1', { state: 'done' }), aTask('s2')]
    expect(achievementLine(detail({ goal: goal({ type: 'oneOff' }), milestones: [], steps }))).toBe('1 of 2 steps done')
  })
})

describe('pushedDates', () => {
  const later = [
    milestone('m1', 'hit', { targetDate: '2026-11-02' }),
    milestone('m2', 'notYet', { targetDate: '2026-11-08' }),
    milestone('m3', 'upcoming', { targetDate: '2026-11-30' }),
    milestone('m4', 'upcoming'),
    milestone('m5', 'upcoming', { targetDate: '2026-12-28' }),
  ]

  function datesOf(milestones: { targetDate?: string | null }[]) {
    return milestones.map((row) => row.targetDate)
  }

  it('moves the later dated milestones by the same number of days', () => {
    expect(datesOf(pushedDates(goal(), later, 'm2', '2026-11-29'))).toEqual([
      '2026-11-02',
      '2026-11-29',
      '2026-12-21',
      undefined,
      '2027-01-18',
    ])
  })

  it('never goes past the deadline', () => {
    expect(datesOf(pushedDates(goal({ deadline: '2027-01-04' }), later, 'm2', '2026-11-29'))).toEqual([
      '2026-11-02',
      '2026-11-29',
      '2026-12-21',
      undefined,
      '2027-01-04',
    ])
    expect(pushedDates(goal({ deadline: '2026-11-20' }), later, 'm2', '2026-12-01')[1].targetDate).toBe('2026-11-20')
  })

  it('pulls nothing in when moved earlier', () => {
    expect(datesOf(pushedDates(goal(), later, 'm3', '2026-11-20'))).toEqual([
      '2026-11-02',
      '2026-11-08',
      '2026-11-20',
      undefined,
      '2026-12-28',
    ])
  })

  it('moves nothing else when the milestone had no date', () => {
    expect(datesOf(pushedDates(goal(), later, 'm4', '2026-12-14'))).toEqual([
      '2026-11-02',
      '2026-11-08',
      '2026-11-30',
      '2026-12-14',
      '2026-12-28',
    ])
  })

  it('leaves a later milestone that is already hit where it is', () => {
    const withLaterHit = [
      milestone('m1', 'notYet', { targetDate: '2026-11-08' }),
      milestone('m2', 'hit', { targetDate: '2026-11-15' }),
      milestone('m3', 'upcoming', { targetDate: '2026-11-30' }),
    ]

    expect(datesOf(pushedDates(goal(), withLaterHit, 'm1', '2026-11-22'))).toEqual(['2026-11-22', '2026-11-15', '2026-12-14'])
  })

  it('returns copies and leaves the input alone', () => {
    const before = structuredClone(later)
    pushedDates(goal(), later, 'm2', '2026-11-29')

    expect(later).toEqual(before)
  })
})

describe('condenseTimeline', () => {
  // What each shown row is: a milestone's id, 'start', 'goal', or a fold's label.
  function shape(input: GoalDetail): string[] {
    const page = goalPage(input, TODAY)
    return condenseTimeline(page.timeline!).map((row) => {
      if (row.kind === 'fold') return `fold: ${row.label}`
      if (row.kind === 'milestone') return row.milestoneId
      return row.kind
    })
  }

  function strong(statuses: MilestoneStatus[], dates: (string | undefined)[] = []): GoalDetail {
    return detail({
      milestones: statuses.map((status, index) => milestone(`m${index + 1}`, status, dates[index] ? { targetDate: dates[index] } : {})),
    })
  }

  it('shows every row with four milestones or fewer, and says so', () => {
    const input = strong(['hit', 'hit', 'upcoming', 'upcoming'])

    expect(canCondense(goalPage(input, TODAY).timeline!)).toBe(false)
    expect(shape(input)).toEqual(['start', 'm1', 'm2', 'm3', 'm4', 'goal'])
  })

  it('keeps the latest hit, the not-yet Next and the goal, as on Be strong', () => {
    const input = strong(['hit', 'notYet', 'upcoming', 'upcoming', 'upcoming'], [undefined, undefined, '2026-11-30'])

    expect(canCondense(goalPage(input, TODAY).timeline!)).toBe(true)
    expect(shape(input)).toEqual(['start', 'm1', 'm2', 'fold: 3 more: Wk 9, No date, No date', 'goal'])
  })

  it('folds Start with the hit milestones before the latest one', () => {
    const input = strong(['hit', 'hit', 'hit', 'upcoming', 'upcoming', 'upcoming'], [undefined, undefined, undefined, undefined, '2027-01-25', '2027-02-22'])

    expect(shape(input)).toEqual(['fold: Start and 2 hit milestones', 'm3', 'm4', 'fold: 2 more: Wk 17, Wk 21', 'goal'])
  })

  it('says 1 hit milestone in the singular', () => {
    const input = strong(['hit', 'hit', 'upcoming', 'upcoming', 'upcoming'])

    expect(shape(input)[0]).toBe('fold: Start and 1 hit milestone')
  })

  it('keeps the last hit and the goal when all are hit', () => {
    const input = strong(['hit', 'hit', 'hit', 'hit', 'hit'])

    expect(shape(input)).toEqual(['fold: Start and 4 hit milestones', 'm5', 'goal'])
  })

  it('keeps Start, Next and the goal when none are hit', () => {
    const input = strong(['upcoming', 'upcoming', 'upcoming', 'upcoming', 'upcoming'])

    expect(shape(input)).toEqual(['start', 'm1', 'fold: 4 more: No date, No date, No date, No date', 'goal'])
  })

  it('counts the rows each fold hides', () => {
    const input = strong(['hit', 'hit', 'hit', 'upcoming', 'upcoming', 'upcoming'])
    const folds = condenseTimeline(goalPage(input, TODAY).timeline!).filter((row) => row.kind === 'fold')

    expect(folds.map((fold) => fold.hidden)).toEqual([3, 2])
  })

  it('gives each fold its own key, even when two read the same', () => {
    const input = detail({
      milestones: [
        milestone('s1', 'upcoming'),
        milestone('s2', 'upcoming'),
        milestone('s3', 'upcoming'),
        milestone('s4', 'notYet'),
        milestone('s5', 'upcoming'),
        milestone('s6', 'upcoming'),
      ],
    })
    const folds = condenseTimeline(goalPage(input, TODAY).timeline!).filter((row) => row.kind === 'fold')

    expect(folds.map((fold) => fold.label)).toEqual(['2 more: No date, No date', '2 more: No date, No date'])
    expect(folds.map((fold) => fold.key)).toEqual(['fold-s2', 'fold-s5'])
  })
})

describe('shownRowKey', () => {
  it('keys a row by what it stands for', () => {
    const rows = condenseTimeline(goalPage(detail(), TODAY).timeline!)

    expect(rows.map(shownRowKey)).toEqual(['start', 'm1', 'm2', 'm3', 'goal'])
  })
})

describe('backLabel', () => {
  it('names the tab, or the aspiration the goal was opened from', () => {
    expect(backLabel({ screen: 'aspirations' }, BE_FIT)).toBe('Aspirations')
    expect(backLabel({ screen: 'aspiration', aspirationId: 'fit' }, BE_FIT)).toBe('Be fit')
    expect(backLabel({ screen: 'comingUp' }, BE_FIT)).toBe('Coming up')
    expect(backLabel({ screen: 'today' }, BE_FIT)).toBe('Today')
    expect(backLabel({ screen: 'week' }, BE_FIT)).toBe('Week')
    expect(backLabel({ screen: 'day', date: '2026-11-12' }, BE_FIT)).toBe('Thursday')
  })

  it('says nothing it can’t be sure of', () => {
    expect(backLabel({ screen: 'aspiration', aspirationId: 'gone' }, BE_FIT)).toBeUndefined()
    expect(backLabel({ screen: 'aspiration', aspirationId: 'fit' }, undefined)).toBeUndefined()
  })
})

describe('showsAspirationLink', () => {
  it('leaves the link out when back already goes to that aspiration', () => {
    expect(showsAspirationLink({ screen: 'aspiration', aspirationId: 'fit' }, BE_FIT)).toBe(false)
  })

  it('shows it from anywhere else', () => {
    expect(showsAspirationLink({ screen: 'aspirations' }, BE_FIT)).toBe(true)
    expect(showsAspirationLink({ screen: 'today' }, BE_FIT)).toBe(true)
    expect(showsAspirationLink({ screen: 'aspiration', aspirationId: 'calm' }, BE_FIT)).toBe(true)
  })
})

describe('showAllLabel', () => {
  it('counts the milestones and the goal', () => {
    expect(showAllLabel(current(detail()).timeline!)).toBe('Show all 4')
  })
})

describe('the target form', () => {
  it('starts from the target in force, or empty', () => {
    expect(targetDraft(detail())).toEqual({ kind: 'count', sessions: '3', amount: '', unit: 'lifting sessions' })
    expect(targetDraft(detail({ weeklyTarget: null }))).toEqual({ kind: 'count', sessions: '', amount: '', unit: '' })
    expect(targetDraft(detail({ weeklyTarget: { ...TARGET, kind: 'amount', sessions: 4, amount: 12.5, unit: 'miles' } }))).toEqual({
      kind: 'amount',
      sessions: '4',
      amount: '12.5',
      unit: 'miles',
    })
  })

  it('takes a whole number from 1 to 14 and a unit, trimmed', () => {
    expect(parsedTarget({ kind: 'count', amount: '', sessions: ' 4 ', unit: ' gym visits ' })).toEqual({ kind: 'count', sessions: 4, amount: null, unit: 'gym visits' })
    expect(parsedTarget({ kind: 'count', amount: '', sessions: '14', unit: 'runs' })?.sessions).toBe(14)
    for (const sessions of ['0', '-1', '2.5', 'three', '', '15']) {
      expect(parsedTarget({ kind: 'count', amount: '', sessions, unit: 'runs' })).toBeUndefined()
    }
    expect(parsedTarget({ kind: 'count', amount: '', sessions: '3', unit: '  ' })).toBeUndefined()
    expect(parsedTarget({ kind: 'count', amount: '', sessions: '3', unit: 'x'.repeat(101) })).toBeUndefined()
  })

  it('takes an amount target: a total above 0 up to 1,000,000, decimals allowed, over 1 to 14 sessions', () => {
    const miles = { kind: 'amount' as const, sessions: '4', unit: ' miles ' }

    expect(parsedTarget({ ...miles, amount: ' 25 ' })).toEqual({ kind: 'amount', sessions: 4, amount: 25, unit: 'miles' })
    expect(parsedTarget({ ...miles, amount: '12.5' })?.amount).toBe(12.5)
    expect(parsedTarget({ ...miles, amount: '1000000' })?.amount).toBe(1_000_000)
    for (const amount of ['', '0', '-3', 'ten', '1000001', '1.2.3']) {
      expect(parsedTarget({ ...miles, amount })).toBeUndefined()
    }
    expect(parsedTarget({ ...miles, amount: '25', sessions: '15' })).toBeUndefined()
    expect(parsedTarget({ ...miles, amount: '25', unit: '' })).toBeUndefined()
  })

  it("keeps this week's progress against the new target of the same kind, and drops it when the kind changes", () => {
    const counting = detail({ weekProgress: { done: 2, of: 3 } })
    const miles = { kind: 'amount', sessions: 4, amount: 25, unit: 'miles' } as const
    const running = withTarget(counting, miles, TODAY)

    expect(withTarget(counting, { kind: 'count', sessions: 4, unit: 'lifting sessions' }, TODAY).weekProgress).toEqual({ done: 2, of: 4 })
    expect(running.weekProgress).toBeNull()
    expect(withTarget({ ...running, weekProgress: { done: 6.5, of: 25 } }, { ...miles, amount: 30 }, TODAY).weekProgress).toEqual({
      done: 6.5,
      of: 30,
    })
  })

  it('shows a new target at once, from this week', () => {
    const changed = withTarget(detail(), { kind: 'count', sessions: 4, unit: 'lifting sessions' }, TODAY)
    const first = withTarget(detail({ weeklyTarget: null }), { kind: 'count', sessions: 2, unit: 'clean meals' }, TODAY)

    expect(changed.goal.weeklyTarget).toEqual({ kind: 'count', sessions: 4, amount: null, unit: 'lifting sessions', effectiveFrom: '2026-11-09' })
    expect(first.goal.weeklyTarget).toEqual({ kind: 'count', sessions: 2, amount: null, unit: 'clean meals', effectiveFrom: '2026-11-09' })
    expect(current(changed).target).toEqual({ kind: 'weekly', line: '4 lifting sessions', action: 'Edit' })
  })

  it("leaves out how many fit until the save says, so a raise doesn't show the old count against it", () => {
    const raised = withTarget(detail({ weekProgress: { done: 0, of: 3 }, sessionsThisWeek: 3 }), { kind: 'count', sessions: 5, unit: 'lifting sessions' }, TODAY)

    expect(raised.sessionsThisWeek).toBeNull()
  })
})

describe('withSavedTarget', () => {
  const saved = (effectiveFrom: string, sessionsThisWeek: number) => ({
    ...goal(),
    weeklyTarget: { kind: 'count', sessions: 5, amount: null, unit: 'lifting sessions', effectiveFrom } as const,
    sessionsThisWeek,
  })

  it('takes the goal as saved and its count for this week', () => {
    const page = withSavedTarget(detail(), saved('2026-11-09', 4), TODAY)

    expect(page.goal).toEqual({ ...goal(), weeklyTarget: saved('2026-11-09', 4).weeklyTarget })
    expect(page.sessionsThisWeek).toBe(4)
  })

  it("keeps this week's count when the target waits for next week: the save counts next week's", () => {
    const page = withSavedTarget(detail({ sessionsThisWeek: 3 }), saved('2026-11-16', 5), TODAY)

    expect(page.sessionsThisWeek).toBe(3)
  })
})

describe('the add milestone form', () => {
  it('takes a line and an optional date, no later than the deadline', () => {
    expect(parsedMilestone({ measurableLine: ' Bench 172 ', targetDate: '' }, goal())).toEqual({ measurableLine: 'Bench 172' })
    expect(parsedMilestone({ measurableLine: 'Bench 172', targetDate: '2027-01-04' }, goal())).toEqual({
      measurableLine: 'Bench 172',
      targetDate: '2027-01-04',
    })
    expect(parsedMilestone({ measurableLine: '  ', targetDate: '' }, goal())).toBeUndefined()
    expect(parsedMilestone({ measurableLine: 'Paint', targetDate: '2027-01-05' }, goal({ deadline: '2027-01-04' }))).toBeUndefined()
  })

  it('takes no date before the goal started', () => {
    expect(parsedMilestone({ measurableLine: 'Bench 140', targetDate: '2026-09-01' }, goal())).toBeUndefined()
    expect(parsedMilestone({ measurableLine: 'Bench 150', targetDate: '2026-10-05' }, goal())).toEqual({
      measurableLine: 'Bench 150',
      targetDate: '2026-10-05',
    })
  })

  it('adds the milestone last, at once', () => {
    const added = withMilestone(detail(), 'pending', { measurableLine: 'Bench 172' })

    expect(added.milestones.map((row) => row.id)).toEqual(['m1', 'm2', 'm3', 'pending'])
    expect(current(added).timeline!.count).toBe('1 of 5 hit')
  })
})

describe('checking in, shown at once', () => {
  it('marks a milestone hit or not yet with today and the trimmed result', () => {
    const hit = withCheckIn(detail(), 'm2', 'hit', ' Bench 155 ', TODAY)
    const notYet = withCheckIn(detail(), 'm2', 'notYet', '  ', TODAY)

    expect(hit.milestones[1]).toMatchObject({ status: 'hit', result: 'Bench 155' })
    expect(hit.latest).toEqual({ result: 'Bench 155', checkedInOn: TODAY })
    expect(hit.progress).toEqual({ hit: 2, of: 4 })
    expect(notYet.milestones[1]).toMatchObject({ status: 'notYet', result: null })
    expect(notYet.latest).toEqual(detail().latest)
    expect(milestoneRows(current(hit)).find((row) => row.next)?.milestoneId).toBe('m3')
    expect(current(notYet).notYet?.milestoneId).toBe('m2')
  })

  // Every milestone hit, so the goal's own line is Next.
  const allHit = () =>
    detail({
      milestones: [milestone('m1', 'hit', { result: 'Bench 150', checkedInOn: '2026-11-02' }), milestone('m2', 'hit')],
    })

  it("reaches the goal when its own line is hit, and keeps the result as Latest", () => {
    const hit = withCheckIn(allHit(), null, 'hit', ' Bench 175 ', TODAY)

    expect(hit.goal).toMatchObject({ status: 'reached', endedOn: TODAY })
    expect(hit.progress).toEqual({ hit: 3, of: 3 })
    expect(hit.latest).toEqual({ result: 'Bench 175', checkedInOn: TODAY })
    expect(hit.milestones).toEqual(allHit().milestones)
  })

  it("keeps a not yet on the goal's own line as Latest, changing nothing else", () => {
    const notYet = withCheckIn(allHit(), null, 'notYet', 'Bench 170', TODAY)
    const blank = withCheckIn(allHit(), null, 'notYet', ' ', TODAY)

    expect(notYet).toEqual({ ...allHit(), latest: { result: 'Bench 170', checkedInOn: TODAY } })
    expect(blank).toEqual(allHit())
  })

  it('says what was hit', () => {
    expect(hitLine(detail(), 'm2')).toBe('Milestone hit: Line m2')
  })
})

describe('reopening a not-yet milestone, shown at once', () => {
  const notYetDetail = () =>
    detail({
      milestones: [
        milestone('m1', 'hit', { targetDate: '2026-11-02' }),
        milestone('m2', 'notYet', { targetDate: '2026-11-08', result: 'Bench 152' }),
        milestone('m3', 'upcoming', { targetDate: '2026-11-30' }),
      ],
    })

  it('keeps the date: back to upcoming, still Next, the card gone', () => {
    const kept = withReopened(notYetDetail(), 'm2', {})

    expect(kept.milestones.map((row) => [row.status, row.targetDate])).toEqual([
      ['hit', '2026-11-02'],
      ['upcoming', '2026-11-08'],
      ['upcoming', '2026-11-30'],
    ])
    expect(current(kept).notYet).toBeUndefined()
    expect(current(kept).nextCheckIn!.milestoneId).toBe('m2')
  })

  it('moves the date and pushes the later ones out', () => {
    const moved = withReopened(notYetDetail(), 'm2', { targetDate: '2026-11-22' })

    expect(moved.milestones.map((row) => row.targetDate)).toEqual(['2026-11-02', '2026-11-22', '2026-12-14'])
  })

  it('adjusts the line, trimmed', () => {
    const adjusted = withReopened(notYetDetail(), 'm2', { measurableLine: ' Bench 153 ' })

    expect(adjusted.milestones[1]).toMatchObject({ measurableLine: 'Bench 153', status: 'upcoming' })
  })
})

describe('the move and adjust forms', () => {
  it('needs a date within the goal to move, and a line to adjust', () => {
    expect(parsedReopen('move', { measurableLine: 'Line', targetDate: '2026-11-22' }, goal())).toEqual({ targetDate: '2026-11-22' })
    expect(parsedReopen('move', { measurableLine: 'Line', targetDate: '' }, goal())).toBeUndefined()
    expect(parsedReopen('move', { measurableLine: 'Line', targetDate: '2026-09-01' }, goal())).toBeUndefined()
    expect(parsedReopen('adjust', { measurableLine: ' Bench 153 ', targetDate: '' }, goal())).toEqual({ measurableLine: 'Bench 153' })
    expect(parsedReopen('adjust', { measurableLine: 'Bench 153', targetDate: '2026-11-22' }, goal())).toEqual({
      measurableLine: 'Bench 153',
      targetDate: '2026-11-22',
    })
    expect(parsedReopen('adjust', { measurableLine: '  ', targetDate: '' }, goal())).toBeUndefined()
  })

  it('starts from the milestone as it is', () => {
    expect(reopenDraft(detail(), 'm2')).toEqual({ measurableLine: 'Line m2', targetDate: '2026-11-30' })
    expect(reopenDraft(detail(), 'm3')).toEqual({ measurableLine: 'Line m3', targetDate: '' })
  })
})

describe('goalPage actions', () => {
  it('offers Pause on an active goal and Resume on a paused one', () => {
    expect(current(detail()).pauseAction).toBe('Pause')
    expect(current(detail({ goal: goal({ status: 'paused' }) })).pauseAction).toBe('Resume')
  })

  it('gives the End sheet what was achieved', () => {
    expect(current(detail()).achievement).toBe('1 of 4 milestones hit')
  })
})

describe('milestoneDateNote', () => {
  const TODAY_NOTE = '2026-11-11'
  const range = { min: '2026-11-03', max: '2027-06-01' }

  it('says nothing with no date, or one within the goal', () => {
    expect(milestoneDateNote('', range, TODAY_NOTE)).toBeUndefined()
    expect(milestoneDateNote('2026-11-03', range, TODAY_NOTE)).toBeUndefined()
    expect(milestoneDateNote('2027-06-01', range, TODAY_NOTE)).toBeUndefined()
  })

  it('says why a date before the start or after the deadline won\'t save', () => {
    expect(milestoneDateNote('2026-11-02', range, TODAY_NOTE)).toBe("That's before the goal starts, on Nov 3.")
    expect(milestoneDateNote('2027-06-02', range, TODAY_NOTE)).toBe("That's after the goal's deadline, Jun 1, 2027.")
  })

  it('has no end without a deadline', () => {
    expect(milestoneDateNote('2030-01-01', { min: '2026-11-03' }, TODAY_NOTE)).toBeUndefined()
  })
})
