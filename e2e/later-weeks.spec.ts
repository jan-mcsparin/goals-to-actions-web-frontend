import type { Page } from '@playwright/test'
import { expect, openApp, test } from './fixtures'
import { goTo, openWeek } from './screens'
import type { Seed, Week } from './seed'

// Every test starts on Wednesday 16 Dec 2026 at 9 a.m.
const WEEK = '2026-12-14'
const NEXT_WEEK = '2026-12-21'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const sheet = (page: Page) => page.getByRole('dialog')
const replanLink = (page: Page) => page.getByRole('button', { name: /^Re-plan (the rest of this|next) week$/ })

async function setUp(seed: Seed) {
  const goalId = await seed.beStrong(3)
  await seed.item({ name: 'Take out the trash', schedule: { kind: 'weekly', weekdays: ['tuesday'] }, startsOn: '2026-12-16' })
  return goalId
}

const days = (week: Week) => week.tasks.map((task) => `${task.title}|${task.plannedDay}|${task.state}`).sort()

// LATER-18 Plan next week
test('next week is planned when asked, and needs a connection', async ({ page, context, seed }) => {
  await setUp(seed)
  await openWeek(page)
  const thisWeek = days(await seed.week(WEEK))

  await page.getByRole('button', { name: 'Plan next week ›' }).click()
  await expect(heading(page)).toHaveText('Next week')
  await expect(page.getByText('Expected, from your goals and recurring items')).toBeVisible()
  await expect(page.getByText(/^Only what's set to a day shows here so far\./)).toBeVisible()
  const plan = page.getByRole('button', { name: 'Plan next week', exact: true })

  await context.setOffline(true)
  await plan.click()
  await expect(page.getByText('Planning next week needs a connection. Nothing changed.')).toBeVisible()
  await context.setOffline(false)
  expect((await seed.week(NEXT_WEEK)).status).toBe('notOpen')

  await plan.click()

  await expect(page.getByText(/^Planned Wednesday, Dec 16\. Move anything you like\./)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Days' })).toContainText('Lifting session')
  await expect(page.getByRole('region', { name: 'Days' })).toContainText('Take out the trash')
  await expect(page.getByRole('region', { name: 'Progress' })).toBeVisible()
  expect((await seed.week(NEXT_WEEK)).status).toBe('open')
  await page.getByRole('button', { name: 'This week' }).click()
  await expect(page.getByRole('button', { name: 'Next week ›' })).toBeVisible()
  expect(days(await seed.week(WEEK))).toEqual(thisWeek)
})

test("next week's expected note shows only on next week, not on Today or Coming up", async ({ page, seed }) => {
  await setUp(seed)
  const note = page.getByText(/^Only what's set to a day shows here so far\./)
  await openWeek(page)

  await page.getByRole('button', { name: 'Coming up ›' }).click()
  await expect(heading(page)).toHaveText('Coming up')
  await expect(note).toHaveCount(0)
  await goTo(page, 'Today')
  await expect(heading(page)).toHaveText(/^Today · /)
  await expect(note).toHaveCount(0)
})

// LATER-20 Wrap up mid-week
test('the wrap-up sheet says what happens, and Not yet changes nothing', async ({ page, seed }) => {
  await setUp(seed)
  await seed.task({ title: 'Fix the gate' })
  await seed.planNextWeek(NEXT_WEEK)
  await openWeek(page)

  await expect(page.getByText("Whenever you like. If you don't, it closes on its own when Sunday ends.")).toBeVisible()
  await page.getByRole('button', { name: 'Wrap up this week' }).click()

  await expect(sheet(page)).toContainText('0 of 4 done this week.')
  await expect(sheet(page)).toContainText("1 unfinished thing moves to next week's bank.")
  await expect(sheet(page)).toContainText('3 sessions and recurring tasks just lapse')
  await expect(sheet(page)).toContainText(/Next week becomes this week\. This can.t be undone\./)
  await sheet(page).getByRole('button', { name: 'Not yet' }).click()

  await expect(sheet(page)).toBeHidden()
  expect((await seed.week(WEEK)).isCurrent).toBe(true)
})

// LATER-23 Re-plan the rest of this week; LATER-24 Undo, and nothing to move
test.describe('re-planning this week', () => {
  // The goal's sessions as made: Wednesday (today), Thursday and Friday.
  let wednesday: string, handPlaced: string, banked: string

  test.beforeEach(async ({ seed }) => {
    const goalId = await setUp(seed)
    const sessions = (await seed.week(WEEK)).tasks
      .filter((task) => task.goalId === goalId)
      .sort((a, b) => a.plannedDay!.localeCompare(b.plannedDay!))
    ;[wednesday, handPlaced, banked] = sessions.map((task) => task.id)
    // Two put on Saturday by hand, then one of them sent back to the bank.
    await seed.place(handPlaced, { week: WEEK, day: '2026-12-19' })
    await seed.place(banked, { week: WEEK, day: '2026-12-19' })
    await seed.toBank(banked, { week: WEEK })
  })

  const dayOf = async (seed: Seed, taskId: string) => (await seed.week(WEEK)).tasks.find((task) => task.id === taskId)?.plannedDay

  test('re-plan places the banked session from tomorrow on, and leaves the rest', async ({ page, seed }) => {
    await openApp(page)
    await expect(replanLink(page)).toHaveCount(0)
    await openWeek(page)
    const before = await seed.week(WEEK)

    await replanLink(page).click()
    await expect(sheet(page)).toHaveAccessibleName('Re-plan the rest of this week?')
    await expect(sheet(page).getByRole('radio', { name: 'From tomorrow' })).toBeChecked()
    await expect(sheet(page).getByRole('radio', { name: 'Include today' })).not.toBeChecked()
    await sheet(page).getByRole('button', { name: 'Cancel' }).click()
    expect(days(await seed.week(WEEK))).toEqual(days(before))

    await replanLink(page).click()
    await sheet(page).getByRole('button', { name: 'Re-plan' }).click()

    await expect(page.getByText('Re-planned: 1 task moved. Tap to undo.')).toBeVisible()
    expect(await dayOf(seed, handPlaced)).toBe('2026-12-19')
    expect(await dayOf(seed, wednesday)).toBe('2026-12-16') // today is untouched
    const placed = await dayOf(seed, banked)
    expect(placed).not.toBeNull()
    expect(placed! >= '2026-12-17').toBe(true) // from tomorrow on
  })

  test('undo puts it back; a second re-plan has nothing to move', async ({ page, seed }) => {
    await openWeek(page)
    await replanLink(page).click()
    await sheet(page).getByRole('button', { name: 'Re-plan' }).click()
    await expect.poll(() => dayOf(seed, banked)).not.toBeNull()

    await page.getByText('Re-planned: 1 task moved. Tap to undo.').click()

    await expect(page.getByText('Back as it was.')).toBeVisible()
    await expect.poll(() => dayOf(seed, banked)).toBeNull()

    await replanLink(page).click()
    await sheet(page).getByRole('button', { name: 'Re-plan' }).click()
    await expect.poll(() => dayOf(seed, banked)).not.toBeNull()
    const before = days(await seed.week(WEEK))
    await replanLink(page).click()
    await sheet(page).getByRole('button', { name: 'Re-plan' }).click()

    await expect(page.getByText('Nothing needed to move.')).toBeVisible()
    expect(days(await seed.week(WEEK))).toEqual(before)
    expect(await dayOf(seed, handPlaced)).toBe('2026-12-19')
  })
})

// LATER-25 Re-plan next week, and when it isn't offered
test('next week re-plans whole, offline it needs a connection, and later weeks offer nothing', async ({
  page,
  context,
  seed,
}) => {
  const goalId = await setUp(seed)
  await openWeek(page)
  await page.getByRole('button', { name: 'Next week', exact: true }).click()
  await expect(heading(page)).toHaveText('Next week')
  await expect(replanLink(page)).toHaveCount(0) // not before it's planned

  await page.getByRole('button', { name: 'Plan next week', exact: true }).click()
  await expect(page.getByText(/^Planned /)).toBeVisible()
  const thisWeek = days(await seed.week(WEEK))
  await replanLink(page).click()
  await expect(sheet(page)).toHaveAccessibleName('Re-plan next week?')
  await expect(sheet(page).getByRole('radio')).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Re-plan' }).click()
  await expect(sheet(page)).toBeHidden()
  expect(days(await seed.week(WEEK))).toEqual(thisWeek)
  // Spread as at opening: all three sessions on days, one a day.
  const sessionDays = (await seed.week(NEXT_WEEK)).tasks.filter((task) => task.goalId === goalId).map((task) => task.plannedDay)
  expect(sessionDays).toHaveLength(3)
  expect(sessionDays).not.toContain(null)
  expect(new Set(sessionDays).size).toBe(3)

  await page.getByRole('button', { name: 'Next week', exact: true }).click()
  await expect(page.getByText('Dec 28–Jan 3')).toBeVisible()
  await expect(replanLink(page)).toHaveCount(0) // a later week

  await page.getByRole('button', { name: 'This week' }).click()
  await expect(heading(page)).toHaveText('This week')
  await context.setOffline(true)
  await replanLink(page).click()
  await sheet(page).getByRole('button', { name: 'Re-plan' }).click()
  await expect(page.getByText('Re-planning needs a connection. Nothing changed.')).toBeVisible()
  await context.setOffline(false)
  expect(days(await seed.week(WEEK))).toEqual(thisWeek)
})
