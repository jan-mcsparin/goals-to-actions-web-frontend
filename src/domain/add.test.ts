import { describe, expect, it } from 'vitest'
import { GOAL_DEFAULTS } from '../test/goals.ts'
import type { Aspiration, Goal, RecurringItem, Schedule } from '../api/types.ts'
import {
  aspirationChoices,
  aspirationReady,
  emptyGoalDraft,
  emptyRecurringDraft,
  withOfferedAspiration,
  FLEXIBLE_OPTIONS,
  emptyTaskDraft,
  goalChoices,
  goalConfirmation,
  goalInput,
  deadlineNote,
  goalReady,
  MONTH_DAY_OPTIONS,
  monthDayNote,
  NEW_ASPIRATION,
  recurringDraftOf,
  recurringEditInput,
  recurringEditReady,
  recurringInput,
  recurringReady,
  flexibleScheduleOf,
  taskConfirmation,
  taskInput,
  taskReady,
  toggleWeekday,
  WEEKDAY_CHOICES,
  WHEN_LINES,
  withOfferedGoal,
  type GoalDraft,
  type RepeatOption,
  stepChanges,
  type TaskDraft,
} from './add.ts'
import { aWeekRead } from '../test/weeks.ts'
import { repeatText, type Weekday } from './recurring.ts'

const WEDNESDAY = '2026-11-11'
const THIS_MONDAY = '2026-11-09'

// taskWeek went: which week a new task goes in is the server's to decide (ADR-008).

describe('taskConfirmation', () => {
  it('confirms a task on today', () => {
    expect(taskConfirmation({ state: 'open', plannedDay: WEDNESDAY, week: THIS_MONDAY }, WEDNESDAY)).toBe('Added to today.')
  })

  it('says which day a task set on a later day is on', () => {
    expect(taskConfirmation({ state: 'open', plannedDay: '2026-11-13', week: THIS_MONDAY }, WEDNESDAY)).toBe('Set for Fri, Nov 13.')
    expect(taskConfirmation({ state: 'open', plannedDay: '2026-12-12', week: '2026-12-07' }, WEDNESDAY)).toBe('Set for Sat, Dec 12.')
  })

  it('names the year of a day set in another year', () => {
    expect(taskConfirmation({ state: 'open', plannedDay: '2027-01-02', week: '2026-12-28' }, WEDNESDAY)).toBe(
      'Set for Sat, Jan 2, 2027.',
    )
  })

  it("confirms a task in this week's bank", () => {
    expect(taskConfirmation({ state: 'open', plannedDay: null, week: THIS_MONDAY }, WEDNESDAY)).toBe("Added to this week's bank.")
  })

  it("confirms a task in the current week's bank after a wrap-up as this week's (spec 118)", () => {
    expect(taskConfirmation({ state: 'open', plannedDay: null, week: '2026-11-16' }, WEDNESDAY, '2026-11-16')).toBe(
      "Added to this week's bank.",
    )
  })

  it('confirms a task waiting for a later week', () => {
    expect(taskConfirmation({ state: 'open', plannedDay: null, week: '2026-11-23' }, WEDNESDAY)).toBe('Saved for the week of Nov 23.')
  })

  it('confirms a task due beyond the open weeks, which waits with no week', () => {
    expect(taskConfirmation({ state: 'open', plannedDay: null, week: null }, WEDNESDAY)).toBe("Saved. It joins the week it's due.")
  })

  it('names the year of a later week in another year', () => {
    expect(taskConfirmation({ state: 'open', plannedDay: null, week: '2027-01-04' }, WEDNESDAY)).toBe(
      'Saved for the week of Jan 4, 2027.',
    )
  })
})

describe('taskReady', () => {
  const draft = emptyTaskDraft('inBank')

  it('is ready with a title', () => {
    expect(taskReady({ ...draft, title: 'Fill out my ballot' })).toBe(true)
  })

  it('is not ready with a blank title', () => {
    expect(taskReady({ ...draft, title: '' })).toBe(false)
    expect(taskReady({ ...draft, title: '   ' })).toBe(false)
  })

  it('needs a day on a day', () => {
    const onADay = { ...draft, title: 'Dentist cleaning', placement: 'onADay' } as const
    expect(taskReady(onADay)).toBe(false)
    expect(taskReady({ ...onADay, day: '2026-12-12' })).toBe(true)
  })

  it("doesn't need a day elsewhere, even with one typed", () => {
    expect(taskReady({ ...draft, title: 'Call the vet', placement: 'onToday' })).toBe(true)
  })
})

describe('emptyTaskDraft', () => {
  it('starts blank, in the given place', () => {
    expect(emptyTaskDraft('onToday')).toEqual({ title: '', goalId: '', dueDate: '', timeOfDay: null, placement: 'onToday', day: '' })
  })
})

describe('taskInput', () => {
  const draft = emptyTaskDraft('inBank')
  const BY_SIX = { kind: 'by', time: '18:00' } as const

  it('sends only the title when nothing else is set', () => {
    expect(taskInput({ ...draft, title: 'Fill out my ballot' }, WEDNESDAY)).toEqual({ title: 'Fill out my ballot' })
  })

  it('sends the goal and, in the bank, the due date but no time', () => {
    const input = taskInput({ ...draft, title: 'Lift', goalId: 'goal-strong', dueDate: '2026-11-13', timeOfDay: BY_SIX }, WEDNESDAY)

    expect(input).toEqual({ title: 'Lift', goalId: 'goal-strong', dueDate: '2026-11-13' })
  })

  // NewTask is the API's now: "On today" sends today as the day, and the server places it.
  it('sends today and the time on today, but no due date', () => {
    const input = taskInput({ ...draft, title: 'Call the vet', placement: 'onToday', dueDate: '2026-11-13', timeOfDay: BY_SIX }, WEDNESDAY)

    expect(input).toEqual({ title: 'Call the vet', day: WEDNESDAY, timeOfDay: BY_SIX })
  })

  it('sends neither a time nor a due date for Later', () => {
    expect(taskInput({ ...draft, title: 'Book the condo', placement: 'later', dueDate: '2026-11-13', timeOfDay: BY_SIX }, WEDNESDAY)).toEqual({
      title: 'Book the condo',
    })
  })

  describe('on a day', () => {
    const onADay = { ...draft, title: 'Dentist cleaning', placement: 'onADay', day: '2026-12-12' } as const

    it('sends the day and the goal', () => {
      expect(taskInput({ ...onADay, goalId: 'goal-strong' }, WEDNESDAY)).toEqual({
        title: 'Dentist cleaning',
        goalId: 'goal-strong',
        day: '2026-12-12',
      })
    })

    it('sends its time, by or at', () => {
      expect(taskInput({ ...onADay, timeOfDay: BY_SIX }, WEDNESDAY).timeOfDay).toEqual(BY_SIX)
    })

    it('leaves out a due date typed for the bank', () => {
      expect(taskInput({ ...onADay, dueDate: '2026-12-01' }, WEDNESDAY)).toEqual({ title: 'Dentist cleaning', day: '2026-12-12' })
    })
  })

  it("leaves out a day typed for On a day when it's somewhere else", () => {
    expect(taskInput({ ...draft, title: 'Call the vet', day: '2026-12-12' }, WEDNESDAY)).toEqual({ title: 'Call the vet' })
  })
})

describe('WHEN_LINES', () => {
  it('says what each choice does', () => {
    expect(WHEN_LINES).toEqual({
      onToday: "It goes on today's list.",
      inBank: "It waits in this week's bank until you put it on a day.",
      onADay: 'It stays on that day, and the rest of the day is planned around it.',
      later: 'It waits on the goal until you put it in a week or on a day.',
    })
  })
})

describe('goalChoices', () => {
  const goal = (id: string, label: string, status: Goal['status'] = 'active', measurableLine = '-'): Goal => ({
    ...GOAL_DEFAULTS,
    id,
    label,
    measurableLine,
    type: 'building',
    status,
    startDate: '2026-10-01',
  })

  it('offers the active goals only, by label', () => {
    const goals = [goal('g1', 'Be strong'), goal('g2', 'Quit sugar', 'paused'), goal('g3', 'Clear the garage'), goal('g4', 'Run a 10k', 'reached')]

    expect(goalChoices(goals)).toEqual([
      { id: 'g1', label: 'Be strong' },
      { id: 'g3', label: 'Clear the garage' },
    ])
  })

  it('adds the line to goals that share a label, and only those', () => {
    const goals = [goal('g1', 'Verification', 'active', 'Check A'), goal('g2', 'Verification', 'active', 'Check B'), goal('g3', 'Be strong'), goal('g4', 'Be strong', 'paused')]

    expect(goalChoices(goals)).toEqual([
      { id: 'g3', label: 'Be strong' },
      { id: 'g1', label: 'Verification', detail: 'Check A' },
      { id: 'g2', label: 'Verification', detail: 'Check B' },
    ])
  })

  it('adds the aspiration too when the label and line are both shared', () => {
    const fit: Aspiration = { id: 'a1', name: 'Be fit', why: null, position: 1, retiredOn: null, status: 'active', createdAt: '2026-10-01T09:00:00Z' }
    const goals = [{ ...goal('g1', 'Lift', 'active', 'Bench 175'), aspirationId: 'a1' }, goal('g2', 'Lift', 'active', 'Bench 175'), goal('g3', 'Lift', 'active', 'Squat 250')]

    expect(goalChoices(goals, [fit]).map((choice) => choice.detail)).toEqual(['Bench 175 · Be fit', 'Bench 175 · No aspiration', 'Squat 250'])
  })
})

describe('withOfferedGoal', () => {
  const draft = { ...emptyTaskDraft('inBank'), goalId: 'g1' }

  it('keeps an offered goal and clears one not offered', () => {
    expect(withOfferedGoal(draft, [{ id: 'g1', label: 'Be strong' }])).toBe(draft)
    expect(withOfferedGoal(draft, [{ id: 'g2', label: 'Quit sugar' }]).goalId).toBe('')
  })
})

describe('emptyGoalDraft', () => {
  it('starts with no type picked, nothing typed, and How many a week at 3', () => {
    expect(emptyGoalDraft()).toEqual({
      type: undefined,
      label: '',
      measurableLine: '',
      aspirationId: '',
      newAspirationName: '',
      baseline: '',
      target: { kind: 'count' as const, amount: '', sessions: '3', unit: '' },
      startDate: '',
      deadline: '',
    })
  })
})

describe('goalReady', () => {
  const TODAY = '2026-11-11'
  const target = { kind: 'count' as const, amount: '', sessions: '3', unit: 'lifting sessions' }
  const ready: GoalDraft = { ...emptyGoalDraft(), type: 'building', label: 'Be strong', measurableLine: 'bench 175', target }
  const draftWith = (changes: Partial<GoalDraft>): GoalDraft => ({ ...ready, ...changes })

  it('is ready with a type, a label and a line', () => {
    expect(goalReady(ready, TODAY)).toBe(true)
  })

  it('is not ready before a type is picked', () => {
    expect(goalReady(draftWith({ type: undefined }), TODAY)).toBe(false)
  })

  it.each([
    ['a blank label', { label: '   ' }],
    ['a blank line', { measurableLine: '  ' }],
  ])('is not ready with %s', (_, changes) => {
    expect(goalReady(draftWith(changes), TODAY)).toBe(false)
  })

  it('is ready with a whole weekly target and a unit', () => {
    expect(goalReady(draftWith({ target: { kind: 'count' as const, amount: '', sessions: '3', unit: 'lifting sessions' } }), TODAY)).toBe(true)
  })

  it('is not ready as a building goal with no weekly target, which the API needs', () => {
    expect(goalReady(draftWith({ target: { kind: 'count', amount: '', sessions: '', unit: '' } }), TODAY)).toBe(false)
  })

  it.each([
    ['a number without a unit', { kind: 'count' as const, amount: '', sessions: '3', unit: '' }],
    ['a unit without a number', { kind: 'count' as const, amount: '', sessions: '', unit: 'lifting sessions' }],
    ['zero', { kind: 'count' as const, amount: '', sessions: '0', unit: 'lifting sessions' }],
    ['a fraction', { kind: 'count' as const, amount: '', sessions: '2.5', unit: 'lifting sessions' }],
    ['more than 14', { kind: 'count' as const, amount: '', sessions: '15', unit: 'lifting sessions' }],
  ])('is not ready with a weekly target of %s', (_, target) => {
    expect(goalReady(draftWith({ target }), TODAY)).toBe(false)
  })

  it('is ready with a whole amount target: a total, a unit and sessions', () => {
    expect(goalReady(draftWith({ target: { kind: 'amount', amount: '25', unit: 'miles', sessions: '4' } }), TODAY)).toBe(true)
  })

  it('is not ready with an amount target missing its total', () => {
    expect(goalReady(draftWith({ target: { kind: 'amount', amount: '', unit: 'miles', sessions: '4' } }), TODAY)).toBe(false)
  })

  it("ignores a half-typed target on a goal that isn't building, since it isn't shown", () => {
    expect(goalReady(draftWith({ type: 'oneOff', target: { kind: 'count' as const, amount: '', sessions: '3', unit: '' } }), TODAY)).toBe(true)
  })

  it('is ready with a deadline on or after today', () => {
    expect(goalReady(draftWith({ deadline: TODAY }), TODAY)).toBe(true)
  })

  it('is not ready with a deadline before today', () => {
    expect(goalReady(draftWith({ deadline: '2026-11-10' }), TODAY)).toBe(false)
  })

  it("measures a quitting goal's deadline from its start date", () => {
    const quitting = draftWith({ type: 'quitting', startDate: '2026-11-20' })

    expect(goalReady({ ...quitting, deadline: '2026-11-19' }, TODAY)).toBe(false)
    expect(goalReady({ ...quitting, deadline: '2026-11-20' }, TODAY)).toBe(true)
  })

  it('needs a name for a new aspiration', () => {
    expect(goalReady(draftWith({ aspirationId: NEW_ASPIRATION, newAspirationName: '  ' }), TODAY)).toBe(false)
    expect(goalReady(draftWith({ aspirationId: NEW_ASPIRATION, newAspirationName: 'Be fit' }), TODAY)).toBe(true)
  })
})

describe('aspirationReady', () => {
  it('is ready with a name, with or without a why', () => {
    expect(aspirationReady({ name: 'Be fit', why: '' })).toBe(true)
  })

  it('is not ready with a blank name', () => {
    expect(aspirationReady({ name: '   ', why: 'So I can keep skiing' })).toBe(false)
  })
})

describe('aspirationChoices', () => {
  it('offers the active aspirations only, in priority order', () => {
    const aspiration = (id: string, name: string, position?: number): Aspiration => ({
      id,
      name,
      why: null,
      position: position ?? null,
      retiredOn: position ? null : '2026-10-15',
      status: position ? 'active' : 'retired',
      createdAt: '2026-10-01T09:00:00Z',
    })
    const aspirations = [aspiration('a2', 'Keep a calm home', 2), aspiration('a3', 'Speak Spanish'), aspiration('a1', 'Be fit', 1)]

    expect(aspirationChoices(aspirations)).toEqual([
      { id: 'a1', label: 'Be fit' },
      { id: 'a2', label: 'Keep a calm home' },
    ])
  })
})

describe('goalInput', () => {
  const TODAY = '2026-11-11'
  const building = { ...emptyGoalDraft(), type: 'building' as const, label: ' Be strong ', measurableLine: '  bench 175 ' }

  it('sends the label, line and type, trimmed, when nothing else is set', () => {
    expect(goalInput(building, TODAY)).toEqual({ label: 'Be strong', measurableLine: 'bench 175', type: 'building' })
  })

  it('sends the aspiration, baseline, deadline and weekly target when set', () => {
    const draft = {
      ...building,
      aspirationId: 'asp-fit',
      baseline: ' bench 155 ',
      deadline: '2027-06-01',
      target: { kind: 'count' as const, amount: '', sessions: ' 3 ', unit: ' lifting sessions ' },
    }

    expect(goalInput(draft, TODAY)).toEqual({
      label: 'Be strong',
      measurableLine: 'bench 175',
      type: 'building',
      aspirationId: 'asp-fit',
      baseline: 'bench 155',
      deadline: '2027-06-01',
      weeklyTarget: { kind: 'count', sessions: 3, amount: null, unit: 'lifting sessions' },
    })
  })

  it('sends an amount target with its total', () => {
    const draft = { ...building, target: { kind: 'amount' as const, amount: '25', unit: 'miles', sessions: '4' } }

    expect(goalInput(draft, TODAY).weeklyTarget).toEqual({ kind: 'amount', sessions: 4, amount: 25, unit: 'miles' })
  })

  it('leaves out a new aspiration, which is saved first', () => {
    expect(goalInput({ ...building, aspirationId: NEW_ASPIRATION, newAspirationName: 'Be fit' }, TODAY).aspirationId).toBeUndefined()
  })

  it("leaves out a target, start date and where you are now that a goal's type doesn't show", () => {
    const draft = {
      ...building,
      type: 'oneOff' as const,
      target: { kind: 'count' as const, amount: '', sessions: '3', unit: 'sessions' },
      startDate: '2026-11-20',
      baseline: 'not started',
    }

    expect(goalInput(draft, TODAY)).toEqual({ label: 'Be strong', measurableLine: 'bench 175', type: 'oneOff' })
  })

  it("sends a quitting goal's start date, today unless changed", () => {
    const quitting = { ...building, type: 'quitting' as const }

    expect(goalInput(quitting, TODAY).startDate).toBe(TODAY)
    expect(goalInput({ ...quitting, startDate: '2026-11-20' }, TODAY).startDate).toBe('2026-11-20')
  })
})

describe('goalConfirmation', () => {
  it.each([
    ['building', "Saved. Add milestones when you're ready."],
    ['quitting', "Saved. Add milestones when you're ready."],
    ['oneOff', "Saved. Add steps when you're ready."],
  ] as const)('confirms a %s goal', (type, line) => {
    expect(goalConfirmation({ type, weeklyTarget: null, sessionsThisWeek: null })).toBe(line)
  })

  it('says how many sessions fit when a building goal starts late in the week', () => {
    const weeklyTarget = { kind: 'count', sessions: 3, amount: null, unit: 'lifting sessions', effectiveFrom: '2026-11-16' } as const

    expect(goalConfirmation({ type: 'building', weeklyTarget, sessionsThisWeek: 2 })).toBe(
      "Saved. 2 of 3 fit in what's left of this week, one a day. All 3 start Monday. Add milestones when you're ready.",
    )
    expect(goalConfirmation({ type: 'building', weeklyTarget, sessionsThisWeek: 3 })).toBe("Saved. Add milestones when you're ready.")
  })
})

describe('recurringReady', () => {
  it('needs a name', () => {
    expect(recurringReady({ name: '' })).toBe(false)
    expect(recurringReady({ name: '   ' })).toBe(false)
    expect(recurringReady({ name: 'Take out the trash' })).toBe(true)
  })
})

describe('repeat options', () => {
  it('lists the weekdays from Monday, the 1st to the 30th then the last day, and the flexible choices', () => {
    expect(WEEKDAY_CHOICES.map((choice) => choice.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(MONTH_DAY_OPTIONS).toHaveLength(31)
    expect(MONTH_DAY_OPTIONS[0]).toEqual({ value: '1', label: '1st' })
    expect(MONTH_DAY_OPTIONS[29]).toEqual({ value: '30', label: '30th' })
    expect(MONTH_DAY_OPTIONS[30]).toEqual({ value: '31', label: 'Last day' })
    expect(FLEXIBLE_OPTIONS.map((option) => option.label)).toEqual([
      'Once a week', '2 times a week', '3 times a week', '4 times a week', '5 times a week', '6 times a week',
      'Every two weeks', 'Once a month',
    ])
  })

  it('reads each flexible option back as the schedule it labels', () => {
    const texts = (options: RepeatOption[]) => options.map((option) => repeatText(flexibleScheduleOf(option.value)))
    expect(texts(FLEXIBLE_OPTIONS)).toEqual(FLEXIBLE_OPTIONS.map((option) => option.label))
    expect(flexibleScheduleOf(FLEXIBLE_OPTIONS[2].value)).toEqual({ kind: 'flexible', times: 3, period: 'week' })
    expect(flexibleScheduleOf(FLEXIBLE_OPTIONS[6].value)).toEqual({ kind: 'flexible', times: 1, period: 'twoWeeks' })
  })

  it('refuses a value that is not an option', () => {
    expect(() => flexibleScheduleOf('flexible:9:week')).toThrow()
  })
})

describe('toggleWeekday', () => {
  it('turns a day on in week order, and off', () => {
    expect(toggleWeekday(['thursday'], 'monday')).toEqual(['monday', 'thursday'])
    expect(toggleWeekday(['monday', 'thursday'], 'monday')).toEqual(['thursday'])
  })

  it('keeps the last day on', () => {
    expect(toggleWeekday(['monday'], 'monday')).toEqual(['monday'])
  })
})

describe('monthDayNote', () => {
  it('says a day some months lack falls on their last day', () => {
    expect(monthDayNote(29)).toBe('In shorter months, the last day.')
    expect(monthDayNote(30)).toBe('In shorter months, the last day.')
  })

  it('says nothing for a day every month has, or the last day', () => {
    expect(monthDayNote(28)).toBeUndefined()
    expect(monthDayNote(31)).toBeUndefined()
  })
})

describe('recurringInput', () => {
  it('starts every week on Monday, flexible once a week, under the aspiration it was opened for', () => {
    const draft = emptyRecurringDraft('asp-fit')
    expect(draft).toMatchObject({ name: '', fixedDay: true, every: 'week', weekdays: ['monday'], dayOfMonth: 1, aspirationId: 'asp-fit' })
    expect(flexibleScheduleOf(draft.flexible)).toEqual({ kind: 'flexible', times: 1, period: 'week' })
    expect(emptyRecurringDraft().aspirationId).toBe('')
  })

  it('saves its weekdays, due from today, on Keep life running', () => {
    const draft = { ...emptyRecurringDraft(), name: 'Stretch', weekdays: ['monday', 'thursday'] as Weekday[] }
    expect(recurringInput(draft, WEDNESDAY)).toEqual({
      name: 'Stretch',
      aspirationId: null,
      schedule: { kind: 'weekly', weekdays: ['monday', 'thursday'] },
      startsOn: WEDNESDAY,
    })
  })

  it('saves a day of the month, the last day included', () => {
    const draft = { ...emptyRecurringDraft(), name: 'Pay the card', every: 'month' as const, dayOfMonth: 31 }
    expect(recurringInput(draft, WEDNESDAY).schedule).toEqual({ kind: 'monthly', dayOfMonth: 31 })
  })

  it('saves a flexible choice, due from today, under its aspiration', () => {
    const draft = {
      ...emptyRecurringDraft('asp-fit'),
      name: 'Stretch',
      fixedDay: false,
      flexible: FLEXIBLE_OPTIONS[2].value,
    }
    expect(recurringInput(draft, WEDNESDAY)).toEqual({
      name: 'Stretch',
      aspirationId: 'asp-fit',
      schedule: { kind: 'flexible', times: 3, period: 'week' },
      startsOn: WEDNESDAY,
    })
  })

  it('sends the goal it came from, when kept going from a reached goal', () => {
    const draft = { ...emptyRecurringDraft('asp-fit'), name: 'Be strong', fromGoalId: 'goal-strong' }

    expect(recurringInput(draft, WEDNESDAY)).toMatchObject({ name: 'Be strong', aspirationId: 'asp-fit', fromGoalId: 'goal-strong' })
  })
})

describe('withOfferedAspiration', () => {
  const offered = [{ id: 'asp-fit', label: 'Be fit' }]

  it('keeps an aspiration the picker offers, or none', () => {
    const underFit = { ...emptyRecurringDraft('asp-fit'), name: 'Be strong' }
    const none = emptyRecurringDraft()

    expect(withOfferedAspiration(underFit, offered)).toBe(underFit)
    expect(withOfferedAspiration(none, offered)).toBe(none)
  })

  it('selects none for an aspiration the picker doesn’t offer, such as a retired one, and keeps the rest', () => {
    const underRetired = { ...emptyRecurringDraft('asp-calm'), name: 'Be strong', fromGoalId: 'goal-strong' }

    expect(withOfferedAspiration(underRetired, offered)).toEqual({ ...underRetired, aspirationId: '' })
  })
})

describe('editing a recurring item', () => {
  const trash: RecurringItem = {
    id: 'rec-trash',
    name: 'Take out the trash',
    aspirationId: 'asp-home',
    fromGoalId: null,
    schedule: { kind: 'weekly', weekdays: ['tuesday'] },
    startsOn: '2026-10-01',
    active: true,
    createdAt: '2026-10-01T09:00:00Z',
  }

  const schedules: Schedule[] = [
    { kind: 'weekly', weekdays: ['sunday'] },
    { kind: 'weekly', weekdays: ['monday', 'thursday'] },
    { kind: 'monthly', dayOfMonth: 28 },
    { kind: 'monthly', dayOfMonth: 31 },
    ...FLEXIBLE_OPTIONS.map((option) => flexibleScheduleOf(option.value)),
  ]

  it.each(schedules.map((schedule) => [repeatText(schedule), schedule] as const))(
    'fills the form from %s and sends the same schedule back',
    (_text, schedule) => {
      const item = { ...trash, schedule }

      expect(recurringEditInput(recurringDraftOf(item), item).schedule).toEqual(schedule)
    },
  )

  it('fills in the name, Fixed day or Flexible, and the aspiration', () => {
    expect(recurringDraftOf(trash)).toMatchObject({ name: 'Take out the trash', fixedDay: true, every: 'week', weekdays: ['tuesday'], aspirationId: 'asp-home' })
    expect(recurringDraftOf({ ...trash, schedule: { kind: 'monthly', dayOfMonth: 31 } })).toMatchObject({ every: 'month', dayOfMonth: 31 })
    expect(recurringDraftOf({ ...trash, aspirationId: null, schedule: { kind: 'flexible', times: 2, period: 'week' } })).toMatchObject({
      fixedDay: false,
      aspirationId: '',
    })
  })

  it('keeps the start it has, and sends no goal it came from', () => {
    const fromAGoal = { ...trash, fromGoalId: 'goal-strong' }
    const draft = { ...recurringDraftOf(fromAGoal), name: '  Trash and recycling ', weekdays: ['wednesday'] as Weekday[], aspirationId: '' }

    expect(recurringEditInput(draft, fromAGoal)).toEqual({
      name: 'Trash and recycling',
      aspirationId: null,
      schedule: { kind: 'weekly', weekdays: ['wednesday'] },
      startsOn: '2026-10-01',
    })
  })

  it('is ready to save only once something has changed', () => {
    const draft = recurringDraftOf(trash)

    expect(recurringEditReady(draft, trash)).toBe(false)
    expect(recurringEditReady({ ...draft, name: 'Trash and recycling' }, trash)).toBe(true)
    expect(recurringEditReady({ ...draft, weekdays: ['tuesday', 'friday'] }, trash)).toBe(true)
    expect(recurringEditReady({ ...draft, every: 'month' }, trash)).toBe(true)
    expect(recurringEditReady({ ...draft, fixedDay: false }, trash)).toBe(true)
    expect(recurringEditReady({ ...draft, aspirationId: '' }, trash)).toBe(true)
  })

  it('counts neither spaces round the name nor the other picker as a change', () => {
    const draft = recurringDraftOf(trash)

    expect(recurringEditReady({ ...draft, name: ' Take out the trash ' }, trash)).toBe(false)
    expect(recurringEditReady({ ...draft, flexible: FLEXIBLE_OPTIONS[3].value }, trash)).toBe(false)
    expect(recurringEditReady({ ...draft, dayOfMonth: 15 }, trash)).toBe(false)
  })

  it('needs a name', () => {
    expect(recurringEditReady({ ...recurringDraftOf(trash), name: '  ' }, trash)).toBe(false)
  })
})

describe('deadlineNote', () => {
  const TODAY = '2026-11-11'
  const draft = { ...emptyGoalDraft(), type: 'building' as const }

  it('says nothing with no deadline, or one on or after the start', () => {
    expect(deadlineNote(draft, TODAY)).toBeUndefined()
    expect(deadlineNote({ ...draft, deadline: TODAY }, TODAY)).toBeUndefined()
  })

  it('says a deadline before today is already past', () => {
    expect(deadlineNote({ ...draft, deadline: '2026-11-10' }, TODAY)).toBe("That's already past.")
  })

  it("measures a quitting goal's deadline from its start date", () => {
    const quitting = { ...draft, type: 'quitting' as const, startDate: '2026-11-20' }
    expect(deadlineNote({ ...quitting, deadline: '2026-11-19' }, TODAY)).toBe("That's before the start date.")
    expect(deadlineNote({ ...quitting, deadline: '2026-11-20' }, TODAY)).toBeUndefined()
  })
})

describe("a new step's changes (spec 113)", () => {
  const ids = { taskId: 'step-1', goalId: 'goal-trip', goalLabel: 'Plan the ski trip' }
  const current = aWeekRead({ week: '2026-11-09', nextWeekOpen: false })
  const step = (fields: Partial<TaskDraft>): TaskDraft => ({ ...emptyTaskDraft('later'), title: 'Buy lift passes', ...fields })

  it('Later: added with no day, no due date and no place', () => {
    expect(stepChanges(step({ dueDate: '2026-11-13' }), ids, current, '2026-11-11')).toEqual([
      { kind: 'addTask', taskId: 'step-1', task: { title: 'Buy lift passes', goalId: 'goal-trip' }, goalLabel: 'Plan the ski trip', place: null },
    ])
  })

  it("In the bank: added, then sent to this week's bank carrying the step", () => {
    const [added, banked] = stepChanges(step({ placement: 'inBank' }), ids, current, '2026-11-11')

    expect(added).toMatchObject({ kind: 'addTask', place: null })
    expect(banked).toMatchObject({ kind: 'toBank', taskId: 'step-1', week: '2026-11-09', task: { id: 'step-1', title: 'Buy lift passes', week: null } })
  })

  it('In the bank with a due date in an open week: the API banks it there, so one change', () => {
    expect(stepChanges(step({ placement: 'inBank', dueDate: '2026-11-13' }), ids, current, '2026-11-11')).toEqual([
      expect.objectContaining({ kind: 'addTask', place: { week: '2026-11-09', day: null } }),
    ])
  })

  it('On today and on a day: added on the day', () => {
    expect(stepChanges(step({ placement: 'onToday' }), ids, current, '2026-11-11')[0]).toMatchObject({
      task: { day: '2026-11-11' },
      place: { week: '2026-11-09', day: '2026-11-11' },
    })
    expect(stepChanges(step({ placement: 'onADay', day: '2026-11-13' }), ids, current, '2026-11-11')).toHaveLength(1)
  })
})
