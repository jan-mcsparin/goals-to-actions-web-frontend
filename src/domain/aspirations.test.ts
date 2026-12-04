import { describe, expect, it } from 'vitest'
import { amountWeekGoal, countTarget, GOAL_DEFAULTS, listed, type MilestoneFor, type TargetFor, weekGoal, withTargets } from '../test/goals.ts'
import type {
  Aspiration,
  AspirationsOverview,
  Goal,
  ListedGoal,
  RecurringItem,
} from '../api/types.ts'
import {
  aspirationCards,
  aspirationsView,
  goalProgress,
  otherGoals,
  progressLabel,
  retiredAspirations,
  upkeepLine,
  weekCount,
} from './aspirations.ts'


function aspiration(id: string, position: number, extra: Partial<Aspiration> = {}): Aspiration {
  return { id, name: id, why: null, position, status: 'active', createdAt: '2026-10-01T09:00:00Z', retiredOn: null, ...extra }
}

function goal(id: string, extra: Partial<Goal> = {}): Goal {
  return {
    ...GOAL_DEFAULTS,
    id,
    label: id,
    measurableLine: 'A measurable line',
    type: 'building',
    status: 'active',
    startDate: '2026-10-05',
    aspirationId: 'fit',
    ...extra,
  }
}

function target(goalId: string, sessions: number): TargetFor {
  return countTarget(goalId, sessions)
}

function recurring(name: string, aspirationId: string | null = null, active = true): RecurringItem {
  return { id: `rec-${name}`, name, aspirationId: aspirationId, fromGoalId: null, schedule: { kind: 'flexible', times: 1, period: 'week' }, startsOn: '2026-10-01', active, createdAt: '2026-10-01T09:00:00Z' }
}

// Targets and milestones are given per goal; each goal gets its target and
// the progress the API would send.
type OverviewParts = Partial<Omit<AspirationsOverview, 'goals'>> & {
  goals?: Goal[]
  milestones?: MilestoneFor[]
  weeklyTargets?: TargetFor[]
}

function overviewOf({ goals = [], milestones = [], weeklyTargets, ...parts }: OverviewParts): AspirationsOverview {
  return {
    aspirations: [aspiration('fit', 1)],
    recurringItems: [],
    weekGoals: [],
    ...parts,
    goals: listed(withTargets(goals, weeklyTargets), milestones),
  }
}

function listedGoal(id: string, hit: number, of: number, extra: Partial<Goal> = {}): ListedGoal {
  return { ...goal(id, extra), progress: { hit, of }, weekProgress: null }
}

describe('aspirationCards', () => {
  it('lists active aspirations in priority order, leaving retired ones out', () => {
    const cards = aspirationCards(
      overviewOf({
        aspirations: [
          aspiration('home', 2),
          aspiration('spanish', 3, { status: 'retired' }),
          aspiration('fit', 1, { name: 'Be fit', why: 'To keep skiing.' }),
        ],
      }),
    )

    expect(cards.map((card) => card.aspirationId)).toEqual(['fit', 'home'])
    expect(cards[0]).toMatchObject({ name: 'Be fit', why: 'To keep skiing.' })
    expect(cards[1].why).toBeUndefined()
  })

  it('groups goals under their aspiration, paused ones included and past ones left out', () => {
    const [fit, home] = aspirationCards(
      overviewOf({
        aspirations: [aspiration('fit', 1), aspiration('home', 2)],
        goals: [
          goal('strong'),
          goal('garage', { aspirationId: 'home' }),
          goal('mobility', { status: 'paused' }),
          goal('5k', { status: 'reached' }),
          goal('swim', { status: 'ended' }),
          goal('passport', { aspirationId: null }),
        ],
      }),
    )

    expect(fit.goals.map((row) => row.goalId)).toEqual(['strong', 'mobility'])
    expect(fit.goals[1].progress).toBe('Paused')
    expect(home.goals.map((row) => row.goalId)).toEqual(['garage'])
  })

  it('has no goal rows for an aspiration with no goals', () => {
    expect(aspirationCards(overviewOf({}))[0].goals).toEqual([])
  })

  it("names the aspiration's active recurring items on one line", () => {
    const [fit, home] = aspirationCards(
      overviewOf({
        aspirations: [aspiration('fit', 1), aspiration('home', 2)],
        recurringItems: [
          recurring('Stretch', 'fit'),
          recurring('Hockey', 'fit'),
          recurring('Yoga', 'fit', false),
          recurring('Pay rent'),
        ],
      }),
    )

    expect(fit.recurringLine).toBe('2 recurring: Stretch, Hockey')
    expect(home.recurringLine).toBe('No recurring items')
  })

  it('carries the week count only when a goal has a weekly target', () => {
    const [fit, home] = aspirationCards(
      overviewOf({
        aspirations: [aspiration('fit', 1), aspiration('home', 2)],
        goals: [goal('strong'), goal('garage', { aspirationId: 'home', type: 'oneOff' })],
        weeklyTargets: [target('strong', 3)],
        weekGoals: [weekGoal('strong', 'fit', 1, 3)],
      }),
    )

    expect(fit.week).toEqual({ done: 1, total: 3, label: '1 of 3 this week' })
    expect(home.week).toBeUndefined()
  })
})

describe('goalProgress', () => {
  it('says Milestone for building and quitting goals and Step for one-off goals', () => {
    expect(progressLabel('building', 1, 6)).toBe('Milestone 1 of 6')
    expect(progressLabel('quitting', 0, 1)).toBe('Milestone 0 of 1')
    expect(progressLabel('oneOff', 3, 6)).toBe('Step 3 of 6')
  })

  // How the count is made (the goal as the final milestone, a reached goal
  // complete) is the API's, and tested there and in the mock client.
  it("reads the goal's progress as the API counts it", () => {
    expect(goalProgress(listedGoal('strong', 1, 6))).toBe('Milestone 1 of 6')
    expect(goalProgress(listedGoal('look-good', 0, 1))).toBe('Milestone 0 of 1')
  })

  it('reads Reached or Ended for a past goal', () => {
    expect(goalProgress(listedGoal('5k', 4, 4, { status: 'reached' }))).toBe('Reached')
    expect(goalProgress(listedGoal('look-good', 0, 1, { status: 'ended' }))).toBe('Ended')
  })

  it('adds the deadline to a one-off goal, and to no other type', () => {
    expect(goalProgress(listedGoal('garage', 3, 6, { type: 'oneOff', deadline: '2026-12-15' }))).toBe(
      'Step 3 of 6 · by Dec 15',
    )
    expect(goalProgress(listedGoal('garage', 3, 6, { type: 'oneOff' }))).toBe('Step 3 of 6')
    expect(goalProgress(listedGoal('garage', 3, 6, { deadline: '2026-12-15' }))).toBe('Milestone 3 of 6')
  })

  it('reads Paused in place of the count', () => {
    expect(goalProgress(listedGoal('cook', 1, 2, { status: 'paused' }))).toBe('Paused')
  })
})

// The bars read the week's goals (the API's): only active building goals with a target that
// week are on it, so paused goals and goals with no target never reach weekCount.
describe('weekCount', () => {
  it("sums the done sessions and targets of the aspiration's goals on the week", () => {
    const count = weekCount('fit', { weekGoals: [weekGoal('strong', 'fit', 1, 3), weekGoal('endurance', 'fit', 1, 2)] })

    expect(count).toEqual({ done: 2, total: 5, label: '2 of 5 this week' })
  })

  it("caps each goal at its own target, so one goal can't hide another", () => {
    const count = weekCount('fit', { weekGoals: [weekGoal('strong', 'fit', 0, 3), weekGoal('endurance', 'fit', 4, 2)] })

    expect(count?.label).toBe('2 of 5 this week')
  })

  it("counts an amount goal as its sessions times the share logged, rounded down (#32)", () => {
    const count = weekCount('fit', { weekGoals: [weekGoal('strong', 'fit', 1, 3), amountWeekGoal('run', 'fit', 14, 25, 4)] })

    expect(count).toEqual({ done: 3, total: 7, label: '3 of 7 this week' })
  })

  it('caps an amount goal at its sessions', () => {
    const count = weekCount('fit', { weekGoals: [amountWeekGoal('run', 'fit', 40, 25, 4)] })

    expect(count?.label).toBe('4 of 4 this week')
  })

  it("leaves out other aspirations' goals and goals under none", () => {
    const count = weekCount('fit', {
      weekGoals: [weekGoal('strong', 'fit', 1, 3), weekGoal('cook', 'home', 1, 5), weekGoal('read', null, 1, 4)],
    })

    expect(count?.label).toBe('1 of 3 this week')
  })

  it('gives nothing when none of its goals is on the week', () => {
    expect(weekCount('fit', { weekGoals: [weekGoal('cook', 'home', 1, 5)] })).toBeUndefined()
  })
})

describe('otherGoals', () => {
  it('holds goals with no aspiration, with their reached and ended goals apart', () => {
    const other = otherGoals(
      overviewOf({
        goals: [
          goal('strong'),
          goal('passport', { aspirationId: null, type: 'oneOff', deadline: '2026-12-19' }),
          goal('reading', { aspirationId: null, status: 'paused' }),
          goal('taxes', { aspirationId: null, type: 'oneOff', status: 'reached' }),
          goal('blog', { aspirationId: null, status: 'ended' }),
        ],
      }),
    )

    expect(other?.goals).toEqual([
      { goalId: 'passport', label: 'passport', progress: 'Step 0 of 1 · by Dec 19' },
      { goalId: 'reading', label: 'reading', progress: 'Paused' },
    ])
    expect(other?.past.map((row) => row.progress)).toEqual(['Reached', 'Ended'])
  })

  it('takes in an active goal whose aspiration is retired, until it is brought back', () => {
    const spanish = aspiration('spanish', 0, { status: 'retired', position: null, retiredOn: '2026-11-10' })
    const other = otherGoals(
      overviewOf({
        aspirations: [aspiration('fit', 1), spanish],
        goals: [
          goal('talk', { aspirationId: 'spanish' }),
          goal('read', { aspirationId: 'spanish', status: 'paused' }),
          goal('a2', { aspirationId: 'spanish', status: 'reached' }),
          goal('strong'),
        ],
      }),
    )

    expect(other?.goals.map((row) => row.goalId)).toEqual(['talk'])
    expect(other?.past).toEqual([])
  })

  it('is left out when every goal has an aspiration', () => {
    expect(otherGoals(overviewOf({ goals: [goal('strong')] }))).toBeUndefined()
  })

  it('is kept when only past goals have no aspiration', () => {
    const other = otherGoals(overviewOf({ goals: [goal('taxes', { aspirationId: null, status: 'reached' })] }))

    expect(other?.goals).toEqual([])
    expect(other?.past).toHaveLength(1)
  })
})

describe('upkeepLine', () => {
  it('counts the recurring items with no aspiration, the paused ones apart', () => {
    const recurringItems = [recurring('Pay rent'), recurring('Laundry'), recurring('Old chore', undefined, false), recurring('Stretch', 'fit')]

    expect(upkeepLine({ recurringItems })).toBe('2 recurring · 1 paused')
    expect(upkeepLine({ recurringItems: recurringItems.slice(0, 2) })).toBe('2 recurring')
    expect(upkeepLine({ recurringItems: [recurring('Old chore', undefined, false)] })).toBe('1 paused')
  })

  it('says so when there are none', () => {
    expect(upkeepLine({ recurringItems: [recurring('Stretch', 'fit')] })).toBe('No recurring items')
  })
})

describe('retiredAspirations', () => {
  it('lists retired aspirations by name', () => {
    const aspirations = [aspiration('fit', 1), aspiration('spanish', 3, { name: 'Speak Spanish', status: 'retired' })]

    expect(retiredAspirations({ aspirations })).toEqual([{ aspirationId: 'spanish', name: 'Speak Spanish' }])
  })
})

describe('aspirationsView', () => {
  it('is empty only when there are no aspirations and no goals', () => {
    expect(aspirationsView(overviewOf({ aspirations: [] })).isEmpty).toBe(true)
    expect(aspirationsView(overviewOf({})).isEmpty).toBe(false)
    expect(
      aspirationsView(overviewOf({ aspirations: [], goals: [goal('passport', { aspirationId: null })] })).isEmpty,
    ).toBe(false)
  })

  it('puts the cards, other goals, upkeep line and retired list together', () => {
    const view = aspirationsView(
      overviewOf({
        aspirations: [aspiration('fit', 1), aspiration('spanish', 2, { status: 'retired' })],
        goals: [goal('strong'), goal('passport', { aspirationId: null })],
        recurringItems: [recurring('Pay rent')],
      }),
    )

    expect(view.cards.map((card) => card.aspirationId)).toEqual(['fit'])
    expect(view.otherGoals?.goals.map((row) => row.goalId)).toEqual(['passport'])
    expect(view.upkeepLine).toBe('1 recurring')
    expect(view.retired.map((retired) => retired.aspirationId)).toEqual(['spanish'])
  })
})
