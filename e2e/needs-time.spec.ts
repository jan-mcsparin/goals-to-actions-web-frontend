import type { Page } from '@playwright/test'
import { expect, openApp, reloadApp, test } from './fixtures'
import { goTo } from './screens'
import type { Week } from './seed'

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

  test('Drop takes it off the plan', async ({ page, seed }) => {
    await card(page).getByRole('button', { name: 'Drop' }).click()

    await expect(card(page)).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: 'Fix the gate' })).toHaveCount(0)
    // Kept in history as dropped, not deleted: the API's tests hold that; the week read leaves it out.
    await expect.poll(async () => (await seed.week('2026-12-28')).tasks.some((task) => task.title === 'Fix the gate')).toBe(false)
  })
})

async function setVisibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)
}
