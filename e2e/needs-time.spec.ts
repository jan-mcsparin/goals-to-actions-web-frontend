import type { Page } from '@playwright/test'
import { expect, openApp, reloadApp, test } from './fixtures'
import { goTo, openAdd, openGoal, openSettings, openWeek, stepWeek } from './screens'
import type { Seed, Week } from './seed'

// Needs time to pass (TIME-01 to 14, in ../docs/checks/11-needs-time.md). Tests start on Wednesday
// 16 Dec 2026 at 9 a.m. unless they say otherwise.
const WEEK = '2026-12-14'
const NEXT_WEEK = '2026-12-21'
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const sheet = (page: Page) => page.getByRole('dialog')
const titled = async (seed: Seed, monday: string, title: string) =>
  (await seed.week(monday)).tasks.filter((task) => task.title === title)

test('Today is the day the test starts at, for the phone and the API', async ({ page, seed }) => {
  await seed.task({ title: 'Fill out my ballot', day: '2026-12-16' })
  const weekRead = page.waitForResponse((response) => response.url().endsWith('/api/weeks/2026-12-14'))

  await openApp(page)

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Wednesday')
  await expect(page.getByRole('checkbox', { name: 'Fill out my ballot' })).toBeVisible()
  // The browser's own read carries the moment: on the real date this week isn't current.
  expect(((await (await weekRead).json()) as Week).isCurrent).toBe(true)
})

test.describe('late in the week', () => {
  test.use({ now: '2026-12-20T10:00' }) // Sunday, eleven days after these tests were written

  test("the API's today is the test's: a day before it goes to the bank", async ({ seed }) => {
    await seed.task({ title: 'Return library book', day: '2026-12-18' })

    const week = await seed.week('2026-12-14')

    expect(week.isCurrent).toBe(true)
    expect(week.tasks.find((task) => task.title === 'Return library book')?.plannedDay).toBeNull()
  })
})

test.describe('around midnight', () => {
  test.use({ now: '2026-12-13T23:30' })

  // The phone and the API agree on the day either side of midnight, in the person's zone.
  test('late on Sunday is Sunday, and just after midnight is Monday', async ({ page, at, seed }) => {
    await seed.task({ title: 'Lay out gym clothes', day: '2026-12-13' })
    await openApp(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Sunday')
    await expect(page.getByRole('checkbox', { name: 'Lay out gym clothes' })).toBeVisible()

    await at('2026-12-14T00:30')
    await reloadApp(page)

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Monday')
    await expect(page.getByText('Nothing planned today. The day is yours.')).toBeVisible()
  })
})

test.describe('just before midnight', () => {
  test.use({ now: '2026-12-14T23:58' })

  // TIME-14 Today follows the date
  // The app goes to the background before midnight and comes back after it, as on an iPhone whose
  // screen locks. (Left on screen, it also checks once a minute: too slow to wait for here, so
  // that part is covered by useToday's unit test.)
  test('Today follows the date past midnight without a reload', async ({ page, at }) => {
    await openApp(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Monday')

    await setVisibility(page, 'hidden')
    await at('2026-12-15T00:01')
    await setVisibility(page, 'visible')

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Tuesday', { timeout: 1000 })
  })
})

// TIME-05 What rolls over and what lapses
test('at the week turn, what you added carries over to the bank and sessions lapse', async ({ page, at, seed }) => {
  const goalId = await seed.goal({
    label: 'Be strong',
    measurableLine: 'bench 175',
    type: 'building',
    weeklyTarget: { kind: 'count', sessions: 3, unit: 'lifting sessions' },
  })
  const stepsGoalId = await seed.goal({ label: 'Fix the shed', measurableLine: 'The shed is fixed', type: 'oneOff' })
  await seed.task({ title: 'Buy roofing nails', goalId: stepsGoalId, day: '2026-12-17' })
  await seed.task({ title: 'Fix the gate', day: '2026-12-18' })
  const fixedId = await seed.item({ name: 'Water the tree', schedule: { kind: 'weekly', weekdays: ['friday'] }, startsOn: '2026-12-16' })
  const flexibleId = await seed.item({ name: 'Stretch', schedule: { kind: 'flexible', times: 2, period: 'week' }, startsOn: '2026-12-16' })

  await at('2026-12-21T09:00') // the Monday after
  const next = await seed.week('2026-12-21')

  const inBank = (title: string) => next.tasks.find((task) => task.title === title && task.plannedDay === null)
  expect(inBank('Fix the gate')).toBeTruthy()
  expect(inBank('Buy roofing nails')).toBeTruthy()
  expect(inBank('Water the tree')).toBeTruthy()
  expect(next.tasks.filter((task) => task.goalId === goalId)).toHaveLength(3)
  expect(next.tasks.filter((task) => task.recurringItemId === flexibleId)).toHaveLength(2)
  // The fixed-day item: the one carried over, and this week's own on Friday.
  expect(next.tasks.filter((task) => task.recurringItemId === fixedId)).toHaveLength(2)

  await openApp(page)
  await goTo(page, 'Week')
  const bank = page.getByRole('region', { name: /^Bank · / })
  await expect(bank).toContainText('Fix the gate')
  await expect(bank).toContainText('Buy roofing nails')
  await expect(page.locator('body')).not.toContainText(/missed/i)
})

// TIME-07 Still matter?
test.describe('a task carried over twice', () => {
  test.beforeEach(async ({ page, at, seed }) => {
    await seed.task({ title: 'Fix the gate', day: '2026-12-18' })
    await at('2026-12-21T09:00')
    // The app is used in the week between, so each week closes in its turn and the task is
    // carried over twice, as on a phone opened every week.
    await seed.week('2026-12-21')
    await at('2026-12-28T09:00')
    await openApp(page)
  })

  const card = (page: Page) => page.getByRole('group', { name: /^Still matter\?/ })

  test('Today asks if it still matters, without saying how long; Not now waits a day', async ({ page, at }) => {
    await expect(card(page)).toContainText('Fix the gate')
    for (const name of ['Keep', 'Reschedule', 'Drop', 'Not now']) {
      await expect(card(page).getByRole('button', { name })).toBeVisible()
    }
    await expect(card(page)).not.toContainText(/\d+\s*(day|week)s?|ago/i)

    await card(page).getByRole('button', { name: 'Not now' }).click()
    await expect(card(page)).toHaveCount(0)

    await at('2026-12-29T09:00')
    await reloadApp(page)
    await expect(card(page)).toBeVisible()
  })

  test('Keep leaves it be, and asks again only after two more carry-overs', async ({ page, seed, at }) => {
    await card(page).getByRole('button', { name: 'Keep' }).click()
    await expect(card(page)).toHaveCount(0)
    await expect.poll(async () => (await seed.week('2026-12-28')).tasks.filter((task) => task.title === 'Fix the gate').length).toBe(1)

    await at('2027-01-04T09:00')
    await reloadApp(page)
    await expect(heading(page)).toHaveText(/^Today/)
    await expect(card(page)).toHaveCount(0)

    await at('2027-01-11T09:00')
    await reloadApp(page)
    await expect(card(page)).toContainText('Fix the gate')
  })

  test('Reschedule puts it on the day picked', async ({ page, seed }) => {
    await card(page).getByRole('button', { name: 'Reschedule' }).click()
    await sheet(page).getByRole('button', { name: 'Thursday' }).click()
    await expect(card(page)).toHaveCount(0)
    await expect.poll(async () => (await seed.week('2026-12-28')).tasks.find((task) => task.title === 'Fix the gate')?.plannedDay).toBe(
      '2026-12-31',
    )
  })

  test('Drop takes it off the plan', async ({ page, seed }) => {
    await card(page).getByRole('button', { name: 'Drop' }).click()

    await expect(card(page)).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: 'Fix the gate' })).toHaveCount(0)
    // Kept in history as dropped, not deleted: the API's tests hold that; the week read leaves it out.
    await expect.poll(async () => (await seed.week('2026-12-28')).tasks.some((task) => task.title === 'Fix the gate')).toBe(false)
  })
})

// TIME-01 The setting plans next week
test.describe('on a Sunday afternoon', () => {
  test.use({ now: '2026-12-20T17:00' })

  test('set to Sunday evening, next week is planned at 6 p.m., not before', async ({ page, seed, at }) => {
    await seed.beStrong(3)
    await openApp(page)
    await openSettings(page)
    await page.getByLabel("If I haven't planned next week, plan it").selectOption({ label: 'Sunday evening, 6 p.m.' })
    await expect.poll(async () => (await seed.settings()).planNextWeek).toBe('sundayEvening')
    await goTo(page, 'Week')
    await expect(page.getByRole('button', { name: 'Plan next week ›' })).toBeVisible()

    await at('2026-12-20T18:01')
    await reloadApp(page)
    await expect(page.getByRole('button', { name: 'Next week ›' })).toBeVisible()
    await stepWeek(page, 'Next week')
    await expect(heading(page)).toHaveText('Next week')
    await expect(page.getByText(/^Planned Sunday, Dec 20\./)).toBeVisible()
    await expect(page.getByRole('region', { name: 'Days' })).toContainText('Lifting session')
  })

  test('set to when the week starts, nothing is planned on Sunday evening', async ({ page, seed, at }) => {
    await seed.beStrong(3)
    await at('2026-12-20T18:01')
    await openWeek(page)
    await expect(page.getByRole('button', { name: 'Plan next week ›' })).toBeVisible()
    expect((await seed.week(NEXT_WEEK)).status).toBe('notOpen')
  })
})

// TIME-02 Wrap up on Sunday; TIME-03 After wrapping up on Sunday
test.describe('on a Sunday evening with next week planned', () => {
  test.use({ now: '2026-12-20T19:00' })

  test('wrapped up on Sunday, next week is this week with Sunday its one leftover day, and tonight counts toward it', async ({ page, seed }) => {
    await seed.beStrong(3)
    await seed.planNextWeek(NEXT_WEEK)
    await openWeek(page)

    const wrapUp = page.getByRole('button', { name: 'Wrap up this week' })
    await expect(wrapUp).toBeVisible()
    await wrapUp.click()
    await sheet(page).locator('.wrap-up-confirm').click()
    await expect(sheet(page)).toBeHidden()

    await expect(heading(page)).toHaveText('This week')
    // Sunday is the one leftover day (../docs/flows.md, closing a week).
    await expect(page.getByText('Dec 20–27', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Days' }).locator('.week-day-name')).toHaveText([
      'Sun 20', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun',
    ])
    await expect(page.getByText(/tap to undo/i)).toHaveCount(0)
    expect((await seed.week(NEXT_WEEK)).isCurrent).toBe(true)

    // TIME-03
    await goTo(page, 'Today')
    await expect(heading(page)).toHaveText('Today · Sunday')
    const add = await openAdd(page)
    await add.getByLabel('What', { exact: true }).fill('Lay out gym clothes')
    await add.getByText('On today', { exact: true }).click()
    await add.getByRole('button', { name: 'Save' }).click()
    await expect.poll(async () => (await titled(seed, NEXT_WEEK, 'Lay out gym clothes')).map((task) => task.plannedDay)).toEqual([
      '2026-12-20',
    ])
    await page.getByRole('checkbox', { name: 'Lay out gym clothes' }).click()
    await expect.poll(async () => (await titled(seed, NEXT_WEEK, 'Lay out gym clothes')).map((task) => task.state)).toEqual(['done'])
  })
})

// TIME-06 A week not opened is skipped
test('a week the app never opened is skipped: the task carries once, and the gap adds nothing', async ({ page, seed, at }) => {
  await seed.task({ title: 'Fix the gate', day: '2026-12-17' })
  const itemId = await seed.item({ name: 'Water the tree', schedule: { kind: 'weekly', weekdays: ['friday'] }, startsOn: '2026-12-16' })

  await at('2026-12-28T09:00') // the week of Dec 21 passes without the app
  const now = await seed.week('2026-12-28')

  expect(now.tasks.filter((task) => task.title === 'Fix the gate').map((task) => task.plannedDay)).toEqual([null])
  // Friday the 18th's, carried, and this week's Friday; none for Christmas Day.
  expect(now.tasks.filter((task) => task.recurringItemId === itemId).map((task) => task.plannedDay).sort()).toEqual([
    '2027-01-01',
    null,
  ])
  await openWeek(page)
  await expect(page.getByRole('region', { name: /^Bank · / }).getByRole('button', { name: 'Fix the gate' })).toHaveCount(1)
})

// TIME-08 Last week; TIME-09 A past day; TIME-10 A late check-off
test.describe('the Monday after an unfinished week', () => {
  test.beforeEach(async ({ page, seed, at }) => {
    await seed.beStrong(3)
    await seed.task({ title: 'Fix the gate', day: '2026-12-17' })
    await at('2026-12-21T09:00')
    await openWeek(page)
  })

  const lastThursday = async (page: Page) => {
    await stepWeek(page, 'Previous week')
    await expect(heading(page)).toHaveText('Last week')
    await page.getByRole('region', { name: 'Days' }).getByRole('button', { name: /^Thu / }).click()
    await expect(heading(page)).toHaveText(/^Thursday/)
  }
  const outcome = (page: Page, title: string) => page.locator('.task-item', { hasText: title }).locator('[id$="-outcome"]')

  test('last week shows as it was, its bank fixed, and ‹ stops at the first week', async ({ page }) => {
    await stepWeek(page, 'Previous week')
    await expect(heading(page)).toHaveText('Last week')
    await expect(page.getByText('Dec 14–20', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Progress' })).toContainText('Be strong')
    const days = page.getByRole('region', { name: 'Days' })
    await expect(days).toContainText('Lifting session')
    await expect(days).toContainText('Fix the gate')
    await expect(page.getByText('Tap to put on a day.')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Previous week', exact: true })).toBeDisabled()
  })

  test('a past day says it passed and how each unfinished task ended, and its sheet only ticks', async ({ page }) => {
    await lastThursday(page)
    await expect(page.getByText('This day has passed. You can still tick off what you did.')).toBeVisible()
    await expect(outcome(page, 'Fix the gate')).toHaveText('Moved on to the next week · tap if you did it')
    await expect(outcome(page, 'Lifting session')).toHaveText('Tap if you did it')
    await expect(page.getByRole('button', { name: 'Pull from bank' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Swap' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Fix the gate', exact: true }).click()
    await expect(sheet(page)).toContainText('This day has passed. Tick it off if you did it.')
    await expect(sheet(page).getByRole('button', { name: /Swap|Delete|Not doing it|Not this time/ })).toHaveCount(0)
  })

  test('a late tick counts for its day and leaves the bank; untick puts it back; dropped since, it can’t be ticked', async ({
    page,
    seed,
  }) => {
    await lastThursday(page)
    const tick = page.getByRole('checkbox', { name: 'Fix the gate' })
    await tick.click()
    await expect(tick).toBeChecked()
    // Done on Thursday, on its row in this week: no longer open in the bank.
    await expect.poll(async () => (await titled(seed, NEXT_WEEK, 'Fix the gate')).map((task) => [task.state, task.completedOn])).toEqual([
      ['done', '2026-12-17'],
    ])

    await tick.click()
    await expect(tick).not.toBeChecked()
    await expect.poll(async () => (await titled(seed, NEXT_WEEK, 'Fix the gate')).map((task) => [task.state, task.plannedDay])).toEqual([
      ['open', null],
    ])

    // Dropped from this week's bank, it can't be ticked on its old day.
    await page.getByRole('button', { name: /^Back to / }).click()
    await stepWeek(page, 'Next week')
    await page.getByRole('region', { name: /^Bank · / }).getByRole('button', { name: 'Fix the gate', exact: true }).click()
    await sheet(page).getByRole('button', { name: 'Not doing it' }).click()
    await page.getByRole('dialog', { name: /^Not doing “Fix the gate”/ }).getByRole('button', { name: 'Not doing it' }).click()
    await expect(page.getByRole('region', { name: /^Bank/ })).not.toContainText('Fix the gate')
    await lastThursday(page)
    await expect(outcome(page, 'Fix the gate')).toHaveText('Moved on to the next week')
    await expect(page.getByRole('checkbox', { name: 'Fix the gate' })).toBeDisabled()
  })
})

// TIME-11 A past day of this week
test.describe('a past day of this week', () => {
  test.use({ now: '2026-12-14T09:00' })

  test('Monday, seen on Wednesday, is dimmed, says it passed, offers no pulling, and a tick counts for Monday', async ({
    page,
    seed,
    at,
  }) => {
    await seed.task({ title: 'Call the bank', day: '2026-12-14' })
    await seed.task({ title: 'Pay rent' })
    await at('2026-12-16T09:00')
    await openWeek(page)

    const monday = page.getByRole('region', { name: 'Days' }).getByRole('button', { name: /^Mon / })
    await expect(monday).toHaveAttribute('data-past', 'true')
    await monday.click()
    await expect(page.getByText('This day has passed. You can still tick off what you did.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Pull from bank' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Call the bank', exact: true }).click()
    await expect(sheet(page).getByRole('button', { name: 'Swap' })).toHaveCount(0)
    await sheet(page).getByRole('button', { name: 'Cancel' }).click()

    await page.getByRole('checkbox', { name: 'Call the bank' }).click()
    await expect.poll(async () => (await titled(seed, WEEK, 'Call the bank')).map((task) => [task.plannedDay, task.state])).toEqual([
      ['2026-12-14', 'done'],
    ])
  })
})

// TIME-12 This one slipped
test.describe('a deadline passed', () => {
  test.beforeEach(async ({ seed, at }) => {
    await seed.beStrong(3, { deadline: '2026-12-17' })
    await at('2026-12-19T09:00')
  })
  const slipped = (page: Page) => page.getByRole('region', { name: 'This one slipped' })

  test('the goal page asks first; Push it back takes a new deadline from today on, and the card goes', async ({ page }) => {
    await openApp(page)
    await expect(page.getByRole('main')).not.toContainText(/slipped|deadline/i)
    await openGoal(page, 'Be strong')
    await expect(page.locator('.goal-card').first()).toHaveAccessibleName('This one slipped')
    await expect(slipped(page)).toContainText('The deadline was Thu, Dec 17.')

    await slipped(page).getByRole('button', { name: 'Push it back' }).click()
    const push = page.getByRole('dialog', { name: 'Push it back' })
    const deadline = push.getByLabel('New deadline')
    await expect(deadline).toHaveValue('')
    await expect(deadline).toHaveAttribute('min', '2026-12-19')
    await expect(push.getByRole('button', { name: 'Save' })).toBeDisabled()
    await deadline.fill('2027-01-15')
    await push.getByRole('button', { name: 'Save' }).click()
    await expect(push).toBeHidden()
    await expect(slipped(page)).toHaveCount(0)
    await reloadApp(page)
    await expect(heading(page)).toHaveText('Be strong')
    await expect(slipped(page)).toHaveCount(0)
  })

  test('End it for now ends the goal, with Go again', async ({ page }) => {
    await openApp(page)
    await openGoal(page, 'Be strong')
    await slipped(page).getByRole('button', { name: 'End it for now' }).click()
    await expect(page.getByRole('button', { name: 'Go again' })).toBeVisible()
    await expect(slipped(page)).toHaveCount(0)
  })
})

// TIME-13 A quitting goal's past days
test("a past day's quiet row is answered there, and the run counts held days since the last slip, unanswered ones not breaking it", async ({ page, seed }) => {
  await seed.goal({
    label: 'No sugar',
    measurableLine: "don't want it anymore",
    type: 'quitting',
    aspirationId: await seed.aspiration({ name: 'Be well' }),
    startDate: '2026-12-10',
  })
  await openWeek(page)
  const row = page.getByRole('group', { name: 'No sugar' })
  for (const [day, answer] of [['Mon', 'Held'], ['Tue', 'Held']] as const) {
    await page.getByRole('region', { name: 'Days' }).getByRole('button', { name: new RegExp(`^${day} `) }).click()
    await expect(page.getByText('This day has passed. You can still tick off what you did.')).toBeVisible()
    await row.getByRole('button', { name: answer }).click()
    await expect(row.getByRole('button', { name: `Change: ${answer}` })).toBeVisible()
    await page.getByRole('button', { name: /^Back to / }).click()
  }

  await openGoal(page, 'No sugar')
  // Dec 10 to 13 have no answer, and don't break the run; today isn't over, so it isn't counted.
  await expect(page.locator('.goal-value', { hasText: 'held' })).toHaveText('2 days held · 4 not answered')

  // A slip on the 12th: the run starts after it, with the 13th still unanswered.
  await page.locator('.goal-record-day').nth(4).click()
  const day = page.getByRole('dialog')
  await day.getByRole('button', { name: 'Slipped' }).click()
  await day.getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.goal-value', { hasText: 'held' })).toHaveText('2 days held · 1 not answered')
})

async function setVisibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)
}
