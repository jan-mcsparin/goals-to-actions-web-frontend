import type { Page } from '@playwright/test'
import { expect, openApp, test } from './fixtures'
import { goTo, openWeek } from './screens'
import type { Seed } from './seed'

// Coming up (LATER-11 to 17, in ../docs/checks/07-later-weeks.md). Every test starts on
// Wednesday 16 Dec 2026 at 9 a.m., with the checks' setup: Be strong (3 sessions, a deadline on
// Fri 15 Jan and a milestone on Fri 1 Jan), the trash on Tuesdays, and "Dentist cleaning" on
// Fri 25 Dec at 3 p.m.

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const weeks = (page: Page) => page.locator('.coming-up-week')
const toggle = (page: Page, range: string) => page.getByRole('button', { name: new RegExp(`^${range}`) })

async function setUp(seed: Seed) {
  const goalId = await seed.beStrong(3, { deadline: '2027-01-15' })
  await seed.milestone({ goalId, measurableLine: 'bench 160', targetDate: '2027-01-01' })
  await seed.item({ name: 'Take out the trash', schedule: { kind: 'weekly', weekdays: ['tuesday'] }, startsOn: '2026-12-16' })
  await seed.task({ title: 'Dentist cleaning', day: '2026-12-25', timeOfDay: { kind: 'at', time: '15:00' } })
  return goalId
}

async function openComingUp(page: Page) {
  await openWeek(page)
  await page.getByRole('button', { name: 'Coming up ›' }).click()
  await expect(heading(page)).toHaveText('Coming up')
}

// LATER-11 Coming up
test('Coming up lists the next 12 weeks, the first two open, with their markers', async ({ page, seed }) => {
  await setUp(seed)
  await openComingUp(page)

  await expect(page.getByText('The next 12 weeks, starting next week')).toBeVisible()
  await expect(weeks(page)).toHaveCount(12)
  const expanded = await page.locator('.coming-up-toggle').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-expanded')))
  expect(expanded).toEqual(['true', 'true', ...Array<string>(10).fill('false')])
  await expect(weeks(page).nth(0).locator('.coming-up-range')).toHaveText('Dec 21–27')
  await expect(weeks(page).nth(1).locator('.coming-up-marker')).toHaveText('1 check-in')
  await expect(weeks(page).nth(3).locator('.coming-up-marker')).toHaveText('1 deadline')
  await expect(weeks(page).nth(0).locator('.counts-line, [class*="counts"]').first()).toBeVisible()
  await expect(page.getByRole('button', { name: /Week/ }).first()).toHaveText('‹ Week')
})

// LATER-12 Coming up lists dated things
test('an open week lists what is set to a day, by day, and nothing recurring', async ({ page, seed }) => {
  await setUp(seed)
  await openComingUp(page)

  const first = weeks(page).nth(0)
  await expect(first.locator('.coming-up-date')).toHaveText(['Fri 25'])
  await expect(first.locator('.coming-up-row')).toHaveCount(1)
  await expect(first.locator('.coming-up-row')).toContainText('Dentist cleaning')
  await expect(first.locator('.coming-up-row')).toContainText('at 3 p.m.')
  await expect(first).not.toContainText('Take out the trash')
  await expect(first).not.toContainText('Lifting session')
  await expect(first.getByRole('button', { name: 'See the week ›' })).toBeVisible()

  await expect(weeks(page).nth(1).locator('.coming-up-row')).toContainText(/Milestone 1 of 2 · /)
  await toggle(page, 'Jan 11–17').click()
  await expect(weeks(page).nth(3).locator('.coming-up-row')).toContainText('Be strong')
  await toggle(page, 'Jan 4–10').click()
  await expect(weeks(page).nth(2)).toContainText('Nothing set to a day')
})

// LATER-13 Coming up taps
test('a task opens its day and comes back; a check-in opens the goal', async ({ page, seed }) => {
  await setUp(seed)
  await openComingUp(page)

  await weeks(page).nth(0).getByRole('button', { name: /Dentist cleaning/ }).click()
  await expect(heading(page)).toHaveText(/^Friday/)
  await page.getByRole('button', { name: /Coming up/ }).first().click()
  await expect(heading(page)).toHaveText('Coming up')

  await weeks(page).nth(1).getByRole('button', { name: /Milestone/ }).click()
  await expect(heading(page)).toHaveText(/Be strong/)
})

// LATER-14 Open and close rows
test('rows toggle, and the first two are open again on return', async ({ page, seed }) => {
  await setUp(seed)
  await openComingUp(page)

  await toggle(page, 'Jan 4–10').click()
  await expect(toggle(page, 'Jan 4–10')).toHaveAttribute('aria-expanded', 'true')
  await toggle(page, 'Dec 21–27').click()
  await expect(toggle(page, 'Dec 21–27')).toHaveAttribute('aria-expanded', 'false')

  await goTo(page, 'Week')
  await page.getByRole('button', { name: 'Coming up ›' }).click()

  await expect(toggle(page, 'Dec 21–27')).toHaveAttribute('aria-expanded', 'true')
  await expect(toggle(page, 'Jan 4–10')).toHaveAttribute('aria-expanded', 'false')
})

// LATER-15 Due-date tasks on Coming up
test('a bank task due in a later week is listed there as Due', async ({ page, seed }) => {
  await setUp(seed)
  await seed.task({ title: 'Renew passport', dueDate: '2026-12-31' })
  await openComingUp(page)

  const row = weeks(page).nth(1).locator('.coming-up-row', { hasText: 'Renew passport' })
  await expect(row).toContainText('Due')
})

// LATER-16 Coming up from Today
test("Today's Coming up line opens Coming up, with the way back to Today", async ({ page, seed }) => {
  await setUp(seed)
  await openApp(page)

  await page.getByRole('button', { name: /^Coming up: / }).click()

  await expect(heading(page)).toHaveText('Coming up')
  await expect(page.getByRole('button', { name: /Today/ }).first()).toHaveText('‹ Today')
})

// LATER-17 Fullness is a guide (the bar's colour, never red, is still for an agent)
test('eight tasks on one later day are all kept there, with no warning', async ({ page, seed }) => {
  await setUp(seed)
  for (let n = 1; n <= 8; n += 1) await seed.task({ title: `Errand ${n}`, day: '2026-12-30' })
  await openComingUp(page)

  // Its week is the second, open from the start.
  await expect(weeks(page).nth(1).locator('.coming-up-row', { hasText: /^Errand/ })).toHaveCount(8)
  await expect(page.locator('main')).not.toContainText(/too many|too full|over|limit|warning/i)
  const week = await seed.week('2026-12-28')
  expect(week.tasks.filter((task) => task.plannedDay === '2026-12-30')).toHaveLength(8)
})
