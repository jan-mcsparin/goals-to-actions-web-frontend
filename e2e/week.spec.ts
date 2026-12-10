import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { openWeek } from './screens'
import type { Seed } from './seed'

// Every test starts on Wednesday 16 Dec 2026 at 9 a.m. unless it says otherwise.
const TODAY = '2026-12-16'
const WEEK = '2026-12-14'

async function sessionDays(seed: Seed, goalId: string) {
  return (await seed.week(WEEK)).tasks.filter((task) => task.goalId === goalId).map((task) => task.plannedDay)
}

const dayButton = (page: Page, day: string) => page.getByRole('region', { name: 'Days' }).getByRole('button', { name: new RegExp(`^${day} `) })

// WEEK-03 Sessions are spread
test("a goal's sessions are spread one a day from today on", async ({ page, seed }) => {
  const goalId = await seed.beStrong(3)

  await openWeek(page)

  const days = await sessionDays(seed, goalId)
  expect(days).toHaveLength(3)
  expect(days.every((day) => day !== null && day >= TODAY)).toBe(true)
  expect(new Set(days).size).toBe(3)
  for (const day of ['Wed', 'Thu', 'Fri']) await expect(dayButton(page, day)).toContainText('Lifting session')
})

test.describe('with fewer days left than sessions', () => {
  test.use({ now: '2026-12-19T09:00' }) // Saturday

  test('sessions go one a day, and none waits in the bank', async ({ seed }) => {
    const goalId = await seed.beStrong(3)

    const days = await sessionDays(seed, goalId)

    expect(days.includes(null)).toBe(false)
    expect(new Set(days).size).toBe(days.length)
    expect(days.every((day) => day! >= '2026-12-19')).toBe(true)
  })
})

// WEEK-05 Place from the bank
test('a bank task placed on a day leaves the bank', async ({ page, seed }) => {
  await seed.task({ title: 'Fix the gate' })
  await seed.task({ title: 'Buy stamps' })
  await openWeek(page)
  await expect(page.getByRole('region', { name: 'Bank · 2 not on a day' })).toBeVisible()

  await page.getByRole('button', { name: 'Fix the gate', exact: true }).click()
  const sheet = page.getByRole('dialog')
  // No tick: a bank task can't be checked off from here.
  await expect(sheet.getByRole('checkbox')).toBeDisabled()
  await expect(sheet.getByRole('button', { name: 'Swap' })).toHaveCount(0)
  // Delete comes last, after Not doing it.
  await expect(sheet.locator('.task-sheet-actions').getByRole('button')).toHaveText(['Not doing it', 'Delete (made by mistake)'])
  await sheet.getByText('On a day', { exact: true }).click()
  await expect(sheet.getByLabel('Day', { exact: true })).toHaveAttribute('min', TODAY)
  await sheet.getByLabel('Day', { exact: true }).fill('2026-12-18')
  await sheet.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByText(/^Moved to .*Dec 18\.$/)).toBeVisible()
  await expect(dayButton(page, 'Fri')).toContainText('Fix the gate')
  await expect(page.getByRole('region', { name: 'Bank · 1 not on a day' })).toBeVisible()
  await expect.poll(async () => (await seed.week(WEEK)).tasks.find((task) => task.title === 'Fix the gate')?.plannedDay).toBe('2026-12-18')
})

// WEEK-07 A placed task stays
test('a task placed by hand stays when a new goal arrives', async ({ page, seed }) => {
  await seed.task({ title: 'Fix the gate', day: '2026-12-18' })

  const goalId = await seed.beStrong(4)
  await openWeek(page)

  await expect(dayButton(page, 'Fri')).toContainText('Fix the gate')
  const week = await seed.week(WEEK)
  expect(week.tasks.find((task) => task.title === 'Fix the gate')?.plannedDay).toBe('2026-12-18')
  const days = await sessionDays(seed, goalId)
  expect(days.every((day) => day !== null && day >= TODAY)).toBe(true)
  expect(new Set(days).size).toBe(days.length)
})
