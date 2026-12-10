import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addTask,
  checkOffTask,
  deleteTask,
  getAspirations,
  getWeek,
  placeTask,
  planNextWeek,
  replanWeek,
  setWeeklyTarget,
  undoReplan,
  wrapUpWeek,
} from '../api/client.ts'
import { RefusedError } from '../api/errors.ts'
import { resetStore, store } from '../api/mockStore.ts'
import { Week } from './Week.tsx'
import { isInBank } from '../domain/tasks.ts'
import { unlabelledControls } from '../test/labels.ts'
import { aTask } from '../test/tasks.ts'
import { planNextWeekOnSundayEvening } from '../test/weeks.ts'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return {
    ...actual,
    deleteTask: vi.fn(actual.deleteTask),
    getWeek: vi.fn(actual.getWeek),
    getAspirations: vi.fn(actual.getAspirations),
    placeTask: vi.fn(actual.placeTask),
    planNextWeek: vi.fn(actual.planNextWeek),
    replanWeek: vi.fn(actual.replanWeek),
    undoReplan: vi.fn(actual.undoReplan),
    wrapUpWeek: vi.fn(actual.wrapUpWeek),
  }
})

const WEDNESDAY_DAY = '2026-11-11'

// The real client, for tests that stand in for one week read and pass the rest through.
const actual = await vi.importActual<typeof import('../api/client.ts')>('../api/client.ts')

beforeEach(() => {
  // A test that stands in for a week read leaves the real one behind for the next.
  vi.mocked(getWeek).mockImplementation(actual.getWeek)
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
  resetStore()
})

afterEach(() => {
  vi.useRealTimers()
})

// For the tests that wait out a message: timeouts are faked too, and still
// run on their own so RTL's polling works.
function fakeTimeouts() {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
}

// Taps a bank chip and puts it on a day from its task sheet (spec 112).
async function putOn(user: ReturnType<typeof userEvent.setup>, chip: HTMLElement, day: string) {
  await user.click(chip)
  const sheet = await screen.findByRole('dialog')
  await user.click(within(sheet).getByRole('radio', { name: 'On a day' }))
  fireEvent.change(within(sheet).getByLabelText('Day'), { target: { value: day } })
  await user.click(within(sheet).getByRole('button', { name: 'Save' }))
}

function dayButtons() {
  return within(screen.getByRole('region', { name: 'Days' })).getAllByRole('button')
}

describe('Week', () => {
  it('shows the week and its range', async () => {
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    expect(await screen.findByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
    expect(screen.getByText('Nov 9–15')).toBeDefined()
  })

  it('pins the heading and range at the top', async () => {
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    const pinned = (await screen.findByRole('heading', { level: 1, name: 'This week' })).closest('.screen-top')
    expect(pinned?.textContent).toContain('Nov 9–15')
  })

  it("shows each goal's progress and pacing", async () => {
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    const progress = await screen.findByRole('region', { name: 'Progress' })
    expect(within(progress).getByText('Be strong · Be fit')).toBeDefined()
    expect(within(progress).getByText('1 of 3')).toBeDefined()
    expect(within(progress).getByRole('progressbar', { name: 'Be strong · Be fit' })).toBeDefined()
    expect(within(progress).getByText('Have endurance · Be fit')).toBeDefined()
    expect(within(progress).getByText('3.1 of 10 miles')).toBeDefined()
    expect(within(progress).getAllByText('5 days left · 1 more to plan')).toHaveLength(2)
  })

  it("reads an amount goal's total with its unit (#32)", async () => {
    await setWeeklyTarget('goal-endurance', { kind: 'amount', sessions: 2, amount: 10, unit: 'miles' })
    await checkOffTask('task-run-mon', { completedAt: '2026-11-09T15:10:00.000Z', completedOn: '2026-11-09', valueLogged: 3.1 })
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    const progress = await screen.findByRole('region', { name: 'Progress' })
    expect(within(progress).getByText('3.1 of 10 miles')).toBeDefined()
    const bar = within(progress).getByRole('progressbar', { name: 'Have endurance · Be fit' }) as HTMLProgressElement
    expect([bar.value, bar.max]).toEqual([3.1, 10])
  })

  it('lists Monday to Sunday, marking today and dimming past days', async () => {
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)
    await screen.findByRole('region', { name: 'Days' })

    const days = dayButtons()
    expect(days.map((day) => day.querySelector('.week-day-name')?.textContent)).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ])
    expect(days.map((day) => day.getAttribute('aria-current'))).toEqual([null, null, 'date', null, null, null, null])
    expect(days.map((day) => day.dataset.past)).toEqual(['true', 'true', 'false', 'false', 'false', 'false', 'false'])
    expect(days[0].textContent).toContain('done')
    expect(days[1].textContent).toContain('Take out the trash by 7 a.m.')
    expect(days[6].textContent).toContain('Free day')
  })

  it('marks a full day quietly, and a done day as done', async () => {
    const mockWeek = vi.mocked(getWeek).getMockImplementation()!
    vi.mocked(getWeek).mockImplementationOnce(async (week) => {
      const plan = await mockWeek(week)
      return { ...plan, days: plan.days.map((day) => ({ ...day, full: day.day <= '2026-11-12' })) }
    })
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)
    await screen.findByRole('region', { name: 'Days' })

    const marks = dayButtons().map((day) => day.querySelector('.week-day-mark')?.textContent ?? null)
    expect(marks).toEqual(['done', 'Full', 'Full', 'Full', null, null, null])
  })

  it('opens a day when you tap it', async () => {
    const onOpenDay = vi.fn()
    const user = userEvent.setup()
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={onOpenDay} onOpenComingUp={() => {}} />)
    await screen.findByRole('region', { name: 'Days' })

    await user.click(dayButtons()[3])

    expect(onOpenDay).toHaveBeenCalledWith('2026-11-12')
  })

  it('lists the bank as chips', async () => {
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    const bank = await screen.findByRole('region', { name: 'Bank · 4 not on a day' })
    expect(within(bank).getAllByRole('button').map((chip) => chip.textContent)).toEqual([
      'Lift: deadlift day',
      'Sort the garage shelves',
      'Call the dentist',
      'Run: intervals',
    ])
    expect(within(bank).getByText('Tap to put on a day.')).toBeDefined()
  })

  it('opens the day a message names when it is tapped (L6)', async () => {
    const user = userEvent.setup()
    const onOpenDay = vi.fn()
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={onOpenDay} onOpenComingUp={() => {}} />)

    await user.click(await screen.findByRole('button', { name: 'Call the dentist' }))
    const sheet = await screen.findByRole('dialog', { name: 'Added by you' })
    await user.click(within(sheet).getByRole('radio', { name: 'On a day' }))
    fireEvent.change(within(sheet).getByLabelText('Day'), { target: { value: '2026-11-12' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))
    await user.click(screen.getByRole('button', { name: 'Moved to Thu, Nov 12.' }))

    expect(onOpenDay).toHaveBeenCalledWith('2026-11-12')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('puts a bank task on the day you pick, from today onward', async () => {
    const user = userEvent.setup()
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    await user.click(await screen.findByRole('button', { name: 'Call the dentist' }))
    const sheet = await screen.findByRole('dialog', { name: 'Added by you' })
    await user.click(within(sheet).getByRole('radio', { name: 'On a day' }))
    const input = within(sheet).getByLabelText('Day') as HTMLInputElement
    expect([input.value, input.min]).toEqual([WEDNESDAY_DAY, WEDNESDAY_DAY])

    fireEvent.change(input, { target: { value: '2026-11-12' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Moved to Thu, Nov 12.')).toBeDefined()
    expect(dayButtons()[3].textContent).toContain('Call the dentist')
    expect(screen.getByRole('region', { name: 'Bank · 3 not on a day' })).toBeDefined()
    expect(placeTask).toHaveBeenCalledWith('task-dentist', '2026-11-09', '2026-11-12')
  })

  it("a bank task's sheet: no Swap, no tick, its goal linked", async () => {
    const user = userEvent.setup()
    const onOpenGoal = vi.fn()
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} onOpenGoal={onOpenGoal} />)

    await user.click(await screen.findByRole('button', { name: 'Lift: deadlift day' }))
    const sheet = await screen.findByRole('dialog', { name: 'Goal session' })

    expect(within(sheet).queryByRole('button', { name: 'Swap' })).toBeNull()
    expect(within(sheet).getByRole('checkbox', { name: 'Lift: deadlift day' })).toHaveProperty('disabled', true)
    await user.click(within(sheet).getByRole('button', { name: /weekly target ›$/ }))
    expect(onOpenGoal).toHaveBeenCalled()
  })

  it('deletes a bank task made by mistake, from the sheet it opens', async () => {
    const user = userEvent.setup()
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    await user.click(await screen.findByRole('button', { name: 'Call the dentist' }))
    const sheet = await screen.findByRole('dialog', { name: 'Added by you' })
    await user.click(within(sheet).getByRole('button', { name: 'Delete (made by mistake)' }))
    const asking = await screen.findByRole('dialog', { name: 'Delete “Call the dentist”? It goes as if it was never made.' })
    await user.click(within(asking).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByRole('region', { name: 'Bank · 3 not on a day' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Call the dentist' })).toBeNull()
    expect(deleteTask).toHaveBeenCalledExactlyOnceWith('task-dentist')
  })

  it("keeps a bank task, with a message, when it can't be deleted", async () => {
    vi.mocked(deleteTask).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup()
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    await user.click(await screen.findByRole('button', { name: 'Call the dentist' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Added by you' })).getByRole('button', { name: 'Delete (made by mistake)' }))
    await user.click(within(await screen.findByRole('dialog', { name: /^Delete “Call the dentist”/ })).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText("Couldn't delete that. Try again.")).toBeDefined()
    expect(screen.getByRole('region', { name: 'Bank · 4 not on a day' })).toBeDefined()
  })

  it('updates pacing when a goal task is placed', async () => {
    const user = userEvent.setup()
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    await putOn(user, await screen.findByRole('button', { name: 'Lift: deadlift day' }), '2026-11-14')

    expect(screen.getByText('5 days left · on pace')).toBeDefined()
  })

  it("keeps the chip on its day, with no failure, when the save can't be sent", async () => {
    vi.mocked(placeTask).mockRejectedValue(new Error('offline'))
    const user = userEvent.setup()
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    await putOn(user, await screen.findByRole('button', { name: 'Call the dentist' }), '2026-11-13')
    await act(async () => {})

    expect(placeTask).toHaveBeenCalled()
    expect(dayButtons()[4].textContent).toContain('Call the dentist')
    expect(screen.queryByText(/^Couldn't/)).toBeNull()
    vi.mocked(placeTask).mockReset()
  })

  it('lets a failed save go after a few seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    await sundayEvening()
    vi.mocked(wrapUpWeek).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<Stepping today={SUNDAY_DAY} />)

    await user.click(await screen.findByRole('button', { name: 'Wrap up this week' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Wrap up this week' }))
    expect(await screen.findByRole('status')).toBeDefined()

    act(() => vi.advanceTimersByTime(5000))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it("keeps a load failure until it's tapped", async () => {
    fakeTimeouts()
    vi.mocked(getWeek).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    const message = await screen.findByRole('button', { name: "Couldn't load this week. Try again in a moment." })
    act(() => vi.advanceTimersByTime(60_000))
    expect(screen.getByRole('status')).toBeDefined()

    await user.click(message)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it("still shows the heading and range when it can't load", async () => {
    vi.mocked(getWeek).mockRejectedValueOnce(new Error('offline'))
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    await screen.findByRole('status')
    const heading = screen.getByRole('heading', { level: 1, name: 'This week' })
    expect(heading.closest('.screen-top')).not.toBeNull()
    expect(screen.getByText('Nov 9–15')).toBeDefined()
  })

  it('says so when the bank is empty', async () => {
    const week = await actual.getWeek()
    vi.mocked(getWeek).mockResolvedValueOnce({ ...week, tasks: week.tasks.filter((task) => !isInBank(task)) })
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    const bank = await screen.findByRole('region', { name: 'Bank' })
    expect(within(bank).getByText('Nothing in the bank.')).toBeDefined()
  })
})

const SUNDAY_DAY = '2026-11-15'

async function sundayEvening() {
  await planNextWeekOnSundayEvening()
  vi.setSystemTime(new Date(2026, 10, 15, 18, 0))
}

// Week as App shows it: the week on show lives in the open screen.
function Stepping({ today, from, onOpenDay = () => {} }: { today: string; from?: string; onOpenDay?: (date: string) => void }) {
  const [week, setWeek] = useState(from)
  return <Week onStart={() => {}} today={today} week={week} onShowWeek={setWeek} onOpenDay={onOpenDay} onOpenComingUp={() => {}} />
}

function title() {
  return screen.getByRole('heading', { level: 1 }).textContent
}

describe('Week, how full', () => {
  it("shows the week's counts line and bar under its range", async () => {
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)
    await screen.findByRole('region', { name: 'Days' })

    const header = screen.getByRole('heading', { level: 1 }).closest('header')!
    expect(within(header).getByText(/for \d+ goals?|0 for goals/)).toBeDefined()
    expect(within(header).getByText(/^\d+ upkeep$/)).toBeDefined()
    expect(within(header).getByText(/^\d+ added$/)).toBeDefined()
    expect(within(header).getByRole('img', { name: /^About \d+ things, against a typical week of 25$/ })).toBeDefined()
  })

  it('gives each day of an opened week a bar against its cap', async () => {
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)
    await screen.findByRole('region', { name: 'Days' })

    const bars = dayButtons().map((day) => within(day).getByRole('img').getAttribute('aria-label'))
    expect(bars).toHaveLength(7)
    expect(bars.every((label) => /^\d+ of 4 for a day$/.test(label ?? ''))).toBe(true)
  })
})

describe('Week, any week', () => {
  it('steps back to last week and forward to later ones, with their ranges', async () => {
    const user = userEvent.setup()
    render(<Stepping today={WEDNESDAY_DAY} />)
    await screen.findByRole('region', { name: 'Days' })

    await user.click(screen.getByRole('button', { name: 'Previous week' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Last week' })).toBeDefined()
    expect(screen.getByText('Nov 2–8')).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'Next week' }))
    await user.click(screen.getByRole('button', { name: 'Next week' }))
    expect(title()).toBe('Next week')
    await user.click(screen.getByRole('button', { name: 'Next week' }))
    expect(title()).toBe('Week of Nov 23')
    expect(screen.getByText('Nov 23–29')).toBeDefined()
  })

  it('stops at the first week with rows, and 12 weeks ahead', async () => {
    const user = userEvent.setup()
    // The seed's earliest rows are the garage's steps done two weeks back.
    const { unmount } = render(<Stepping today={WEDNESDAY_DAY} from="2026-10-26" />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Week of Oct 26' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Previous week' }).hasAttribute('disabled')).toBe(true)
    unmount()

    render(<Stepping today={WEDNESDAY_DAY} from="2027-01-25" />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Week of Jan 25, 2027' })).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Next week' }))
    expect(title()).toBe('Week of Feb 1, 2027')
    expect(screen.getByRole('button', { name: 'Next week' }).hasAttribute('disabled')).toBe(true)
  })

  it('opens this week when the remembered one is out of reach', async () => {
    render(<Stepping today={WEDNESDAY_DAY} from="2026-01-05" />)

    expect(await screen.findByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
    await screen.findByRole('region', { name: 'Days' })
    expect(getWeek).not.toHaveBeenCalledWith('2026-01-05')
  })

  it('goes back to this week from any other', async () => {
    const user = userEvent.setup()
    render(<Stepping today={WEDNESDAY_DAY} from="2026-12-07" />)
    await screen.findByRole('heading', { level: 1, name: 'Week of Dec 7' })

    await user.click(screen.getByRole('button', { name: 'This week' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'This week' })).toBeNull()
  })

  it("opens another week's days", async () => {
    const onOpenDay = vi.fn()
    render(<Stepping today={WEDNESDAY_DAY} from="2026-12-07" onOpenDay={onOpenDay} />)
    await screen.findByRole('heading', { level: 1, name: 'Week of Dec 7' })

    await userEvent.click((await screen.findAllByRole('button', { name: /^Tue/ }))[0])

    expect(onOpenDay).toHaveBeenCalledWith('2026-12-08')
  })

  it('says other weeks need a connection when one fails to load, under its header', async () => {
    vi.mocked(getWeek).mockImplementation(async (week) => {
      if (week === '2026-12-07') throw new Error('offline')
      return actual.getWeek(week)
    })
    render(<Stepping today={WEDNESDAY_DAY} from="2026-12-07" />)

    expect(await screen.findByText("Other weeks need a connection. They'll show once you're back online.")).toBeDefined()
    expect(title()).toBe('Week of Dec 7')
    expect(screen.getByText('Dec 7–13')).toBeDefined()
  })
})

describe("Week, a week that hasn't opened", () => {
  it("shows the note and only what's known, day by day", async () => {
    await addTask({ title: 'Dentist cleaning', day: '2026-12-12', timeOfDay: { kind: 'at', time: '15:00' } })
    render(<Stepping today={WEDNESDAY_DAY} from="2026-12-07" />)

    expect(
      await screen.findByText(
        "Only what's set to a day shows here so far. Recurring work is placed when that week is planned, or when it starts.",
      ),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Plan next week' })).toBeNull()
    const summaries = dayButtons().map((day) => day.querySelector('.week-day-summary')?.textContent)
    expect(summaries[1]).toBe('Take out the trash')
    expect(summaries[5]).toBe('Dentist cleaning at 3 p.m.')
    expect(summaries[2]).toBe('Nothing set yet')
  })

  it('has no Progress, Bank or day bars, and still its counts line and bar', async () => {
    render(<Stepping today={WEDNESDAY_DAY} from="2026-12-07" />)
    await screen.findByRole('region', { name: 'Days' })

    expect(screen.queryByRole('region', { name: 'Progress' })).toBeNull()
    expect(screen.queryByRole('region', { name: /^Bank/ })).toBeNull()
    expect(dayButtons().every((day) => within(day).queryByRole('img') === null)).toBe(true)
    expect(screen.getByRole('img', { name: /against a typical week of 25$/ })).toBeDefined()
  })
})

describe('Week, a past week', () => {
  it('lists its bank as it was, with nothing to put on a day', async () => {
    const last = await actual.getWeek('2026-11-02')
    vi.mocked(getWeek).mockImplementation(async (week) =>
      week === '2026-11-02'
        ? { ...last, tasks: [...last.tasks, aTask('Return the library book', { week: '2026-11-02', weekOutcome: 'rolledOver' })] }
        : actual.getWeek(week),
    )
    render(<Stepping today={WEDNESDAY_DAY} from="2026-11-02" />)

    const bank = await screen.findByRole('region', { name: /^Bank/ })
    expect(within(bank).getByText('Return the library book')).toBeDefined()
    expect(within(bank).queryByRole('button')).toBeNull()
    expect(within(bank).queryByText('Tap to put on a day.')).toBeNull()
  })

  it('shows what was on each day, lapsed included', async () => {
    render(<Stepping today={WEDNESDAY_DAY} from="2026-11-02" />)
    await screen.findByRole('heading', { level: 1, name: 'Last week' })

    await waitFor(() => expect(dayButtons()[3].textContent).toContain('Lift: pull day'))
    expect(screen.getByRole('region', { name: 'Progress' })).toBeDefined()
  })
})

describe('Week, planning next week (spec 118)', () => {
  afterEach(() => {
    vi.mocked(getAspirations).mockImplementation(actual.getAspirations)
  })

  // The only goal paused and nothing recurring on (#147).
  async function onlyPaused() {
    const overview = await getAspirations()
    const goals = overview.goals.slice(0, 1).map((goal) => ({ ...goal, status: 'paused' as const }))
    vi.mocked(getAspirations).mockResolvedValue({ ...overview, goals, recurringItems: [] })
  }

  it('offers no Plan next week button on next week while nothing recurring is on (#147)', async () => {
    await onlyPaused()
    const user = userEvent.setup()
    render(<Stepping today={WEDNESDAY_DAY} />)
    await waitFor(() => expect(getAspirations).toHaveBeenCalled())
    await user.click(await screen.findByRole('button', { name: 'Next week' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Next week' })).toBeDefined()
    await screen.findByText(/^Only what's set to a day shows here so far/)
    expect(screen.queryByRole('button', { name: 'Plan next week' })).toBeNull()
  })

  it('keeps Next week › once it is planned, though nothing recurring is on now (#147)', async () => {
    await planNextWeek('2026-11-16')
    await onlyPaused()
    render(<Stepping today={WEDNESDAY_DAY} />)
    await waitFor(() => expect(getAspirations).toHaveBeenCalled())

    expect(await screen.findByRole('button', { name: 'Next week ›' })).toBeDefined()
  })

  async function toNextWeek(user = userEvent.setup()) {
    render(<Stepping today={WEDNESDAY_DAY} />)
    await user.click(await screen.findByRole('button', { name: 'Plan next week ›' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Next week' })).toBeDefined()
    return user
  }

  it("offers it from this week's header on any day, and shows next week with what to expect", async () => {
    await toNextWeek()

    expect(await screen.findByText('Expected, from your goals and recurring items')).toBeDefined()
    expect(screen.getByText(/^Only what's set to a day shows here so far\. Plan it whenever you like/)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Plan next week' })).toBeDefined()
    expect(screen.queryByRole('region', { name: /^Bank/ })).toBeNull()
  })

  it('plans it: its work shows on its days, and the note says when it was planned', async () => {
    const user = await toNextWeek()

    await user.click(await screen.findByRole('button', { name: 'Plan next week' }))

    expect(planNextWeek).toHaveBeenCalledWith('2026-11-16')
    expect(
      await screen.findByText(
        "Planned Wednesday, Nov 11. Move anything you like. Anything you added that's still undone this week joins the bank when the week turns.",
      ),
    ).toBeDefined()
    expect(screen.queryByText('Expected, from your goals and recurring items')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Plan next week' })).toBeNull()
    expect(await screen.findByRole('region', { name: /^Bank/ })).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'This week' }))
    expect(await screen.findByRole('button', { name: 'Next week ›' })).toBeDefined()
  })

  it('says it is planning, and takes no second tap, while the plan is on its way', async () => {
    let finish: () => void = () => {}
    vi.mocked(planNextWeek).mockImplementationOnce(
      (week) => new Promise((resolve) => (finish = () => resolve(actual.planNextWeek(week)))),
    )
    const user = await toNextWeek()

    await user.click(await screen.findByRole('button', { name: 'Plan next week' }))

    const planning = screen.getByRole('button', { name: 'Planning…' }) as HTMLButtonElement
    expect(planning.disabled).toBe(true)
    await user.click(planning)
    expect(planNextWeek).toHaveBeenCalledOnce()
    await act(async () => finish())
    expect(await screen.findByText(/^Planned Wednesday/)).toBeDefined()
  })

  it("leaves this week as it is: it isn't wrapped up", async () => {
    const user = await toNextWeek()
    await user.click(await screen.findByRole('button', { name: 'Plan next week' }))
    await screen.findByText(/^Planned Wednesday/)

    await user.click(screen.getByRole('button', { name: 'This week' }))

    expect(await screen.findByText('Nov 9–15')).toBeDefined()
    expect(wrapUpWeek).not.toHaveBeenCalled()
  })

  it('says planning needs a connection, and changes nothing, when it can\'t be sent', async () => {
    vi.mocked(planNextWeek).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValueOnce(false)
    const user = await toNextWeek()

    await user.click(await screen.findByRole('button', { name: 'Plan next week' }))

    expect(await screen.findByText('Planning next week needs a connection. Nothing changed.')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Plan next week' })).toBeDefined()
  })

  it('reads the weeks again when another device has moved them on', async () => {
    vi.mocked(planNextWeek).mockImplementationOnce(async (week) => {
      await actual.planNextWeek(week)
      throw new RefusedError('Already open')
    })
    const user = await toNextWeek()

    await user.click(await screen.findByRole('button', { name: 'Plan next week' }))

    expect(await screen.findByText(/^Planned Wednesday/)).toBeDefined()
  })

  it('is offered on this week only', async () => {
    render(<Stepping today={WEDNESDAY_DAY} from="2026-11-02" />)
    await screen.findByRole('region', { name: 'Days' })

    expect(screen.queryByRole('button', { name: /^Plan next week/ })).toBeNull()
  })
})

describe('Week after a Thursday wrap-up (spec 118)', () => {
  it('lists every day from the wrap-up day, leftover ones dated, with its range', async () => {
    vi.setSystemTime(new Date(2026, 10, 12, 9, 0))
    await planNextWeek('2026-11-16')
    await wrapUpWeek('2026-11-09')

    render(<Stepping today="2026-11-12" />)

    expect(await screen.findByText('Nov 12–22')).toBeDefined()
    expect(dayButtons().map((day) => day.querySelector('.week-day-name')?.textContent)).toEqual([
      'Thu 12',
      'Fri 13',
      'Sat 14',
      'Sun 15',
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ])
    expect(screen.getByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
  })

  it("lets a bank task go on today or a leftover day", async () => {
    vi.setSystemTime(new Date(2026, 10, 12, 9, 0))
    await planNextWeek('2026-11-16')
    await wrapUpWeek('2026-11-09')
    const user = userEvent.setup()
    render(<Stepping today="2026-11-12" />)

    const bank = await screen.findByRole('region', { name: /^Bank/ })
    await user.click(within(bank).getAllByRole('button')[0])
    const sheet = await screen.findByRole('dialog')
    await user.click(within(sheet).getByRole('radio', { name: 'On a day' }))

    expect((within(sheet).getByLabelText('Day') as HTMLInputElement).min).toBe('2026-11-12')
  })
})

describe('Week, next week', () => {
  it("shows next week's days and bank once it's open, and opens its days", async () => {
    await sundayEvening()
    const onOpenDay = vi.fn()
    render(<Stepping today={SUNDAY_DAY} onOpenDay={onOpenDay} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Next week' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Next week' })).toBeDefined()
    expect(screen.getByText('Nov 16–22')).toBeDefined()
    const bank = await screen.findByRole('region', { name: /^Bank/ })
    expect(within(bank).getAllByRole('button').length).toBeGreaterThan(0)
    await userEvent.click(dayButtons()[1])
    expect(onOpenDay).toHaveBeenCalledWith('2026-11-17')
  })

  it("puts a task from next week's bank on one of its days", async () => {
    await sundayEvening()
    render(<Stepping today={SUNDAY_DAY} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Next week' }))
    const bank = await screen.findByRole('region', { name: /^Bank/ })

    await putOn(userEvent.setup(), within(bank).getAllByRole('button')[0], '2026-11-17')

    expect(placeTask).toHaveBeenCalledWith(expect.any(String), '2026-11-16', '2026-11-17')
    expect(dayButtons()[1].textContent).not.toContain('Free day')
  })
})

describe('Week, wrapping up', () => {
  async function planned(today = WEDNESDAY_DAY) {
    await planNextWeek('2026-11-16')
    render(<Stepping today={today} />)
    await screen.findByRole('region', { name: 'Days' })
  }

  async function openSheet() {
    await planned()
    await userEvent.click(await screen.findByRole('button', { name: 'Wrap up this week' }))
    return await screen.findByRole('dialog')
  }

  it('is offered at the bottom of this week once next week is planned, any day, with when it closes otherwise', async () => {
    await planned()

    expect(await screen.findByRole('button', { name: 'Wrap up this week' })).toBeDefined()
    expect(screen.getByText("Whenever you like. If you don't, it closes on its own when Sunday ends.")).toBeDefined()
  })

  it("isn't offered before next week is planned, nor on next week", async () => {
    render(<Stepping today={WEDNESDAY_DAY} />)
    await screen.findByRole('region', { name: 'Days' })
    expect(screen.queryByRole('button', { name: 'Wrap up this week' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Plan next week ›' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Plan next week' }))
    await screen.findByText(/^Planned Wednesday/)

    expect(screen.queryByRole('button', { name: 'Wrap up this week' })).toBeNull()
  })

  it('opens a sheet that tells the week as it is', async () => {
    const sheet = await openSheet()

    expect(within(sheet).getByText(/^\d+ of \d+ done this week\.$/)).toBeDefined()
    expect(within(sheet).getByText(/unfinished things? moves? to next week's bank/)).toBeDefined()
    expect(within(sheet).getByText(/can.t be undone/)).toBeDefined()
  })

  it('makes next week the current one when confirmed', async () => {
    const sheet = await openSheet()

    await userEvent.click(within(sheet).getByRole('button', { name: 'Wrap up this week' }))

    expect(wrapUpWeek).toHaveBeenCalledWith('2026-11-09')
    // Wrapped up on Wednesday: the new week starts that day (spec 118).
    await waitFor(() => expect(screen.getByText('Nov 11–22')).toBeDefined())
    expect(screen.getByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Wrap up this week' })).toBeNull()
  })

  it('leaves the week as it was, and says so, when wrapping up fails', async () => {
    vi.mocked(wrapUpWeek).mockRejectedValueOnce(new Error('offline'))
    const sheet = await openSheet()

    await userEvent.click(within(sheet).getByRole('button', { name: 'Wrap up this week' }))

    expect(await screen.findByText("Couldn't wrap up the week. Nothing changed.")).toBeDefined()
    expect(screen.getByText('Nov 9–15')).toBeDefined()
  })
})

describe('Coming up ›', () => {
  it.each([
    ['this week', undefined],
    ['a past week', '2026-11-02'],
    ['a later week', '2026-12-07'],
  ])('shows on %s, and opens Coming up from it', async (_name, week) => {
    const user = userEvent.setup()
    const onOpenComingUp = vi.fn()
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} week={week} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={onOpenComingUp} />)

    await user.click(await screen.findByRole('button', { name: 'Coming up ›' }))

    expect(onOpenComingUp).toHaveBeenCalledWith(week)
  })
})

describe('Week, a new account (#116)', () => {
  const NOTHING = { aspirations: [], goals: [], recurringItems: [], weekGoals: [] }

  it('points to the first aspiration and hides the counts line', async () => {
    const user = userEvent.setup()
    vi.mocked(getAspirations).mockResolvedValueOnce(NOTHING)
    const onStart = vi.fn()
    render(<Week onStart={onStart} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    expect(await screen.findByText('Your weeks fill from your goals.')).toBeDefined()
    expect(screen.queryByText(/ for \d* ?goals?/)).toBeNull()
    expect(document.querySelector('.week-fullness')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Name your first aspiration' }))
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ kind: 'aspiration' }))
  })

  it('points to a goal for the first aspiration until one exists', async () => {
    const { aspirations } = await getAspirations()
    vi.mocked(getAspirations).mockResolvedValueOnce({ ...NOTHING, aspirations })
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    expect(await screen.findByRole('button', { name: 'Add a goal' })).toBeDefined()
  })

  it('shows the counts and no pointer once there are goals', async () => {
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    await waitFor(() => expect(getAspirations).toHaveBeenCalled())
    expect(await screen.findByText(/ for \d+ goals?/)).toBeDefined()
    expect(screen.queryByText('Your weeks fill from your goals.')).toBeNull()
  })

  it('offers no planning next week until there is something to plan', async () => {
    vi.mocked(getAspirations).mockResolvedValueOnce(NOTHING)
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    await screen.findByText('Your weeks fill from your goals.')
    expect(screen.queryByRole('button', { name: /^Plan next week/ })).toBeNull()
  })

  it('offers no planning next week when the only goal is paused and nothing recurring is on (#147)', async () => {
    const { aspirations, goals } = await getAspirations()
    const paused = goals.slice(0, 1).map((goal) => ({ ...goal, status: 'paused' as const }))
    vi.mocked(getAspirations).mockResolvedValueOnce({ ...NOTHING, aspirations, goals: paused })
    render(<Week onStart={() => {}} today={WEDNESDAY_DAY} onShowWeek={() => {}} onOpenDay={() => {}} onOpenComingUp={() => {}} />)

    await waitFor(() => expect(getAspirations).toHaveBeenCalled())
    await screen.findByText(/ for \d* ?goals?/)
    expect(screen.queryByRole('button', { name: /^Plan next week/ })).toBeNull()
  })
})

describe('Week, re-planning (spec 123)', () => {
  const session = (id: string, plannedDay: string, fields = {}) => ({
    ...aTask(id, { goalId: 'goal-strong', week: '2026-11-09', plannedDay, ...fields }),
    setAside: false,
  })

  // Two of Be strong's sessions on Thursday: a re-plan from tomorrow moves one.
  beforeEach(() => {
    store.tasks = [session('a', '2026-11-12'), session('b', '2026-11-12')]
  })

  async function openSheet(user = userEvent.setup()) {
    render(<Stepping today={WEDNESDAY_DAY} />)
    await user.click(await screen.findByRole('button', { name: 'Re-plan the rest of this week' }))
    return { user, sheet: await screen.findByRole('dialog', { name: 'Re-plan the rest of this week?' }) }
  }

  it('re-plans from tomorrow, and the toast says what moved', async () => {
    const { user, sheet } = await openSheet()

    expect((within(sheet).getByRole('radio', { name: 'From tomorrow' }) as HTMLInputElement).checked).toBe(true)
    expect(within(sheet).getByText(/^Anything you put on a day yourself/)).toBeDefined()
    expect(unlabelledControls(sheet)).toEqual([]) // #122
    await user.click(within(sheet).getByRole('button', { name: 'Re-plan' }))

    expect(replanWeek).toHaveBeenCalledWith('2026-11-09', false)
    expect(await screen.findByText('Re-planned: 1 task moved. Tap to undo.')).toBeDefined()
  })

  it('includes today when asked', async () => {
    const { user, sheet } = await openSheet()

    await user.click(within(sheet).getByRole('radio', { name: 'Include today' }))
    await user.click(within(sheet).getByRole('button', { name: 'Re-plan' }))

    expect(replanWeek).toHaveBeenCalledWith('2026-11-09', true)
  })

  it('a tap on the toast puts it all back', async () => {
    const { user, sheet } = await openSheet()
    await user.click(within(sheet).getByRole('button', { name: 'Re-plan' }))

    await user.click(await screen.findByText('Re-planned: 1 task moved. Tap to undo.'))

    expect(undoReplan).toHaveBeenCalledWith('2026-11-09', [{ taskId: 'b', fromDay: '2026-11-12', toDay: '2026-11-14' }])
    expect(await screen.findByText('Back as it was.')).toBeDefined()
    expect(store.tasks.map((task) => task.plannedDay)).toEqual(['2026-11-12', '2026-11-12'])
  })

  it('says when nothing needed to move', async () => {
    store.tasks = [session('a', '2026-11-12')]
    const { user, sheet } = await openSheet()

    await user.click(within(sheet).getByRole('button', { name: 'Re-plan' }))

    expect(await screen.findByText('Nothing needed to move.')).toBeDefined()
  })

  it('starts on From tomorrow each time it opens, whatever was picked before Cancel', async () => {
    const { user, sheet } = await openSheet()
    await user.click(within(sheet).getByRole('radio', { name: 'Include today' }))
    await user.click(within(sheet).getByRole('button', { name: 'Cancel' }))

    await user.click(screen.getByRole('button', { name: 'Re-plan the rest of this week' }))

    const reopened = await screen.findByRole('dialog', { name: 'Re-plan the rest of this week?' })
    expect((within(reopened).getByRole('radio', { name: 'From tomorrow' }) as HTMLInputElement).checked).toBe(true)
  })

  it('Cancel sends nothing', async () => {
    const { user, sheet } = await openSheet()

    await user.click(within(sheet).getByRole('button', { name: 'Cancel' }))

    expect(replanWeek).not.toHaveBeenCalled()
  })

  it("says re-planning needs a connection, and changes nothing, when it can't be sent", async () => {
    vi.mocked(replanWeek).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValueOnce(false)
    const { user, sheet } = await openSheet()

    await user.click(within(sheet).getByRole('button', { name: 'Re-plan' }))

    expect(await screen.findByText('Re-planning needs a connection. Nothing changed.')).toBeDefined()
    expect(store.tasks.map((task) => task.plannedDay)).toEqual(['2026-11-12', '2026-11-12'])
  })

  it('is hidden when nothing the app placed is still ahead', async () => {
    store.tasks = [session('a', '2026-11-12', { placedByHand: true }), session('b', '2026-11-10')]
    render(<Stepping today={WEDNESDAY_DAY} />)
    await screen.findByRole('region', { name: 'Days' })

    expect(screen.queryByRole('button', { name: /^Re-plan/ })).toBeNull()
  })

  it("isn't offered while a new account's start line shows", async () => {
    vi.mocked(getAspirations).mockResolvedValueOnce({ aspirations: [], goals: [], recurringItems: [], weekGoals: [] })
    render(<Stepping today={WEDNESDAY_DAY} />)
    await screen.findByText('Your weeks fill from your goals.')
    await screen.findByRole('region', { name: 'Days' })

    expect(screen.queryByRole('button', { name: /^Re-plan/ })).toBeNull()
  })

  it('offers next week once it is planned, with no choice of days', async () => {
    resetStore() // the mock's own data: next week's sessions
    const user = userEvent.setup()
    render(<Stepping today={WEDNESDAY_DAY} />)
    await user.click(await screen.findByRole('button', { name: 'Plan next week ›' }))
    await user.click(await screen.findByRole('button', { name: 'Plan next week' }))
    await screen.findByText(/^Planned Wednesday/)

    await user.click(await screen.findByRole('button', { name: 'Re-plan next week' }))

    const sheet = await screen.findByRole('dialog', { name: 'Re-plan next week?' })
    expect(within(sheet).queryByRole('radio')).toBeNull()
  })
})
