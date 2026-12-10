import type { Page } from '@playwright/test'
import { expect, openApp, test } from './fixtures'
import { goTo, openAdd, openGoal, openWeek } from './screens'
import type { Seed } from './seed'

// Quitting goals (QUIT-01 to 08, in ../docs/checks/08-quitting-and-one-off.md). Every test starts
// on Wednesday 16 Dec 2026 at 9 a.m., with "No sugar" under "Be well".
const TODAY = '2026-12-16'

const noSugar = async (seed: Seed, startDate = TODAY) =>
  seed.goal({
    label: 'No sugar',
    measurableLine: "don't want it anymore",
    type: 'quitting',
    aspirationId: await seed.aspiration({ name: 'Be well' }),
    startDate,
  })

/** The quiet row: a group named for the goal on Today, for the day in a sheet. */
const quitRow = (page: Page) => page.getByRole('group', { name: 'No sugar' })
const urge = (page: Page) => quitRow(page).getByRole('group', { name: 'Urge (optional)' })
const record = (page: Page) => page.locator('.goal-record-day')

// QUIT-01 The form
test('the Quitting form asks a start date, today unless changed, and an optional deadline', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be well' })
  await openApp(page)
  await goTo(page, 'Aspirations')
  const add = await openAdd(page)
  await add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Goal' }).click()
  await add.getByRole('button', { name: 'Quitting' }).click()

  await expect(add.getByLabel('Start date')).toHaveValue(TODAY)
  await expect(add.getByLabel(/^Deadline/)).toHaveValue('')
  await expect(add.getByRole('textbox', { name: 'How many a week' })).toHaveCount(0)
  await expect(add.getByRole('group', { name: 'Weekly target' })).toHaveCount(0)
})

// QUIT-02 Today's quiet row, QUIT-03 Answer, then rate, QUIT-04 Change and clear
test("Today's quiet row takes an answer, then an urge, and both can change or clear", async ({ page, seed }) => {
  await noSugar(seed)
  await seed.task({ title: 'Call the bank', day: TODAY })
  await openApp(page)

  await expect(quitRow(page).getByRole('button')).toHaveText(['Held', 'Slipped'])
  // It isn't counted with the tasks.
  await expect(page.getByText('0 of 1 done')).toBeVisible()
  await expect(urge(page)).toHaveCount(0)

  await quitRow(page).getByRole('button', { name: 'Held' }).click()
  await expect(quitRow(page).getByRole('button', { name: 'Change: Held' })).toBeVisible()
  await expect(urge(page).getByRole('button')).toHaveText(['Low', 'Some', 'Strong'])
  const some = urge(page).getByRole('button', { name: 'Some' })
  await some.click()
  await expect(some).toHaveAttribute('aria-pressed', 'true')
  await some.click()
  await expect(some).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText('0 of 1 done')).toBeVisible()

  // QUIT-04
  await quitRow(page).getByRole('button', { name: 'Change: Held' }).click()
  await expect(quitRow(page).getByRole('button').first()).toHaveText('Held')
  await expect(quitRow(page).getByRole('button', { name: 'Clear' })).toBeVisible()
  await quitRow(page).getByRole('button', { name: 'Slipped' }).click()
  await expect(quitRow(page).getByRole('button', { name: 'Change: Slipped' })).toBeVisible()
  await urge(page).getByRole('button', { name: 'Strong' }).click()
  await quitRow(page).getByRole('button', { name: 'Change: Slipped' }).click()
  await quitRow(page).getByRole('button', { name: 'Clear' }).click()
  await expect(quitRow(page).getByRole('button')).toHaveText(['Held', 'Slipped'])
  await expect(urge(page)).toHaveCount(0)
})

test("the quiet row shows on an empty day too", async ({ page, seed }) => {
  await noSugar(seed)
  await openApp(page)
  await expect(page.getByText('Nothing planned today. The day is yours.')).toBeVisible()
  await expect(quitRow(page).getByRole('button')).toHaveText(['Held', 'Slipped'])
})

// QUIT-05 The goal page, QUIT-06 Fill in a day from the page
test("the goal page counts held days and lists the days since the start, each one answerable", async ({ page, seed }) => {
  await noSugar(seed, '2026-12-13')
  await openApp(page)
  await quitRow(page).getByRole('button', { name: 'Held' }).click()
  await expect(quitRow(page).getByRole('button', { name: 'Change: Held' })).toBeVisible()

  await openGoal(page, 'No sugar')
  await expect(page.locator('.goal-value', { hasText: 'held' })).toHaveText(/^1 day held/)
  await expect(page.getByRole('heading', { name: 'Recent days' })).toBeVisible()
  // Today, then the three days back to the start; none before it.
  await expect(record(page)).toHaveCount(4)
  await expect(record(page).first().locator('.goal-record-answer')).toHaveText('Held')
  for (const n of [1, 2, 3]) await expect(record(page).nth(n).locator('.goal-record-answer')).toHaveText('–')

  // QUIT-06: a day opens a sheet to answer it and rate the urge; the page follows at once.
  await record(page).nth(1).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Slipped' }).click()
  await sheet.getByRole('button', { name: 'Low' }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(sheet).toBeHidden()
  await expect(record(page).nth(1).locator('.goal-record-answer')).toHaveText('Slipped')
  await expect(record(page).nth(1).locator('.goal-record-urge')).toHaveText('Low urge')

  await record(page).first().click()
  await expect(sheet.getByRole('button', { name: 'Held' })).toHaveAttribute('aria-pressed', 'true')
  await sheet.getByRole('button', { name: 'Clear' }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(record(page).first().locator('.goal-record-answer')).toHaveText('–')
})

// QUIT-07 Never a prompt, QUIT-08 Reached when you say so
test('nothing asks for an answer, a later day offers none, and only End goal reaches it', async ({ page, seed }) => {
  await noSugar(seed)
  await openApp(page)

  // Unanswered, Today asks nothing: no card, no badge, no dialog.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Screens' })).not.toContainText(/\d/)

  // A later day has no buttons to answer.
  await openWeek(page)
  await page.getByRole('region', { name: 'Days' }).getByRole('button', { name: /^Fri / }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Friday/)
  await expect(quitRow(page).getByRole('button')).toHaveCount(0)

  // Answered every day so far, it still isn't reached until End goal says so.
  await goTo(page, 'Today')
  await quitRow(page).getByRole('button', { name: 'Held' }).click()
  await openGoal(page, 'No sugar')
  await expect(page.locator('.goal-outcome-line')).toHaveCount(0)
  await page.getByRole('button', { name: 'End goal' }).click()
  await page.getByRole('dialog', { name: 'End goal' }).getByRole('button', { name: 'I reached it' }).click()
  await expect(page.locator('.goal-outcome-line')).toHaveText(/^Reached/)
  await expect(page.getByRole('button', { name: 'Keep it going' })).toHaveCount(0)
})
