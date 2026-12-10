import type { Page } from '@playwright/test'
import { expect, openApp, test } from './fixtures'
import { goTo, openGoal, openWeek } from './screens'
import type { Seed } from './seed'

// One-off goals and their steps (ONE-01 to 11, in ../docs/checks/08-quitting-and-one-off.md).
// Every test starts on Wednesday 16 Dec 2026 at 9 a.m., with "Clear the garage: car fits inside",
// no aspiration, a deadline 30 days ahead.
const TODAY = '2026-12-16'
const WEEK = '2026-12-14'

const garage = (seed: Seed) =>
  seed.goal({ label: 'Clear the garage', measurableLine: 'car fits inside', type: 'oneOff', deadline: '2027-01-15' })

/** Three steps as ONE-02 leaves them: two waiting on the goal, the third in this week's bank. */
async function threeSteps(seed: Seed, goalId: string) {
  const wall = await seed.task({ title: 'Empty the left wall', goalId })
  const skip = await seed.task({ title: 'Book a skip', goalId })
  const bike = await seed.task({ title: 'Sell the bike', goalId })
  await seed.toBank(bike, { week: WEEK })
  return { wall, skip, bike }
}

const steps = (page: Page) => page.getByRole('region', { name: 'Steps' })
const stepTitles = (page: Page) => steps(page).locator('.task-title')
const stepLine = (page: Page, title: string) => steps(page).locator('.goal-step', { hasText: title }).locator('.task-subline')
const stepCount = (page: Page) => steps(page).locator('.goal-section-head span')
const openStep = async (page: Page, title: string) => {
  await steps(page).getByRole('button', { name: new RegExp(`^${title}`) }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet).toBeVisible()
  return sheet
}

// ONE-01 The page, ONE-02 Add steps, one after another
test('a one-off goal starts with no steps, and Add step stays open for the next one', async ({ page, seed }) => {
  await garage(seed)
  await openApp(page)
  await goTo(page, 'Aspirations')
  await expect(page.locator('.goal-row', { hasText: 'Clear the garage' })).toContainText('No steps yet · by Jan 15')
  await expect(page.locator('.goal-row', { hasText: 'Clear the garage' })).not.toContainText('Step 0 of 0')
  await openGoal(page, 'Clear the garage')

  await expect(stepCount(page)).toHaveText('No steps yet')
  await expect(page.getByRole('region', { name: 'Milestones' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Next check-in' })).toHaveCount(0)

  await steps(page).getByRole('button', { name: '+ Add step' }).click()
  const add = page.getByRole('dialog', { name: 'Add step' })
  await expect(add).toContainText('For Clear the garage. The sheet stays open for the next one.')
  await expect(add.getByRole('group', { name: 'What to add' })).toHaveCount(0)
  await expect(add.getByRole('group', { name: 'For a goal (optional)' })).toHaveCount(0)
  await expect(add.getByRole('radio', { name: 'Later' })).toBeChecked()
  await expect(add).toContainText('It waits on the goal until you put it in a week or on a day.')

  const what = add.getByLabel('What', { exact: true })
  for (const title of ['Empty the left wall', 'Book a skip']) {
    await what.fill(title)
    await add.getByRole('button', { name: 'Save' }).click()
    await expect(add.getByText('Step added.')).toBeVisible()
    await expect(what).toHaveValue('')
    await expect(what).toBeFocused()
    await expect(add.getByRole('radio', { name: 'Later' })).toBeChecked()
  }
  await add.getByText('In the bank', { exact: true }).click()
  await what.fill('Sell the bike')
  await add.getByRole('button', { name: 'Save' }).click()
  await expect(what).toHaveValue('')
  await expect(add.getByRole('radio', { name: 'In the bank' })).toBeChecked()
  await add.getByRole('button', { name: 'Close' }).click()

  await expect(stepTitles(page)).toHaveText(['Empty the left wall', 'Book a skip', 'Sell the bike'])
  await expect(stepCount(page)).toHaveText('0 of 3 done')
  await expect(stepLine(page, 'Empty the left wall')).toHaveText('Not in a week yet')
  await expect(stepLine(page, 'Book a skip')).toHaveText('Not in a week yet')
  await expect(stepLine(page, 'Sell the bike')).toHaveText("In this week's bank")
})

// ONE-03 A step's sheet, ONE-04 Order, ONE-05 On a day, and Later again
test("a step's sheet has When, Order and Delete; it moves up, onto a day and back to Later", async ({ page, seed }) => {
  const goalId = await garage(seed)
  await threeSteps(seed, goalId)
  await openApp(page)
  await openGoal(page, 'Clear the garage')

  const sheet = await openStep(page, 'Book a skip')
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText('Step 2 of 3')
  await expect(sheet.getByRole('button', { name: /^From / })).toHaveCount(0)
  await expect(sheet.getByRole('button', { name: 'Swap' })).toHaveCount(0)
  await expect(sheet.getByRole('radiogroup', { name: 'When' }).getByRole('radio')).toHaveCount(3)
  await expect(sheet.getByRole('radio', { name: 'Later' })).toBeChecked()
  await expect(sheet.locator('.order-row > div > p')).toHaveText('2nd of 3')
  await expect(sheet.getByRole('button', { name: 'Not doing it' })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Delete (made by mistake)' })).toBeVisible()

  // ONE-04
  await sheet.getByRole('button', { name: 'Move up' }).click()
  await expect(sheet.locator('.order-row > div > p')).toHaveText('1st of 3')
  await expect(sheet.getByRole('button', { name: 'Move up' })).toBeDisabled()
  await expect(stepTitles(page)).toHaveText(['Book a skip', 'Empty the left wall', 'Sell the bike'])
  // Offline, it says so, and nothing moves.
  await page.context().setOffline(true)
  await sheet.getByRole('button', { name: 'Move down' }).click()
  await expect(sheet.getByRole('alert')).toHaveText("Can't reorder offline. Try again when you're back online.")
  await expect(sheet.locator('.order-row > div > p')).toHaveText('1st of 3')
  await page.context().setOffline(false)
  await sheet.getByRole('button', { name: 'Cancel' }).click()
  await expect(stepTitles(page)).toHaveText(['Book a skip', 'Empty the left wall', 'Sell the bike'])

  // ONE-05: a waiting step onto today; it shows on Today, and its line names the day.
  const wall = await openStep(page, 'Empty the left wall')
  await wall.getByText('On a day', { exact: true }).click()
  await wall.getByLabel('Day', { exact: true }).fill(TODAY)
  await wall.getByRole('button', { name: 'Save' }).click()
  await expect(wall).toBeHidden()
  await expect(page.getByText(/^Set for /)).toBeVisible()
  await expect(stepLine(page, 'Empty the left wall')).toContainText(/Today|Dec 16/)

  // Later again, offline: it shows at once, and leaves Week's bank.
  await page.context().setOffline(true)
  const bike = await openStep(page, 'Sell the bike')
  await bike.getByText('Later', { exact: true }).click()
  await bike.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved for later.')).toBeVisible()
  await expect(stepLine(page, 'Sell the bike')).toHaveText('Not in a week yet')
  await page.context().setOffline(false)
  await expect.poll(async () => (await seed.week(WEEK)).tasks.some((task) => task.title === 'Sell the bike')).toBe(false)

  await goTo(page, 'Today')
  await expect(page.getByRole('checkbox', { name: 'Empty the left wall' })).toBeVisible()
  await openWeek(page)
  await expect(page.getByRole('region', { name: 'Bank' })).not.toContainText('Sell the bike')
})

// ONE-06 Tick on Today, ONE-07 Tick on the page, ONE-08 The last step asks nothing
test('steps tick off on Today or the page in any order, and the last asks nothing', async ({ page, seed }) => {
  const goalId = await garage(seed)
  const { wall, bike } = await threeSteps(seed, goalId)
  await seed.place(wall, { week: WEEK, day: TODAY })
  await openApp(page)

  await expect(page.getByRole('button', { name: 'Empty the left wall', exact: true })).toContainText('Clear the garage')
  await page.getByRole('checkbox', { name: 'Empty the left wall' }).click()
  await expect(page.getByRole('checkbox', { name: 'Empty the left wall' })).toBeChecked()

  await openGoal(page, 'Clear the garage')
  await expect(stepCount(page)).toHaveText('1 of 3 done')
  await expect(steps(page).getByRole('checkbox', { name: 'Empty the left wall' })).toHaveAttribute('aria-checked', 'true')
  await expect(stepLine(page, 'Empty the left wall')).toHaveText('Done')

  // ONE-07: on the page, out of order.
  await steps(page).getByRole('checkbox', { name: 'Book a skip' }).click()
  await expect(stepCount(page)).toHaveText('2 of 3 done')

  // ONE-08: the last one, from today; nothing asks whether the goal is reached.
  await seed.place(bike, { week: WEEK, day: TODAY })
  await goTo(page, 'Today')
  await page.getByRole('checkbox', { name: 'Sell the bike' }).click()
  await openGoal(page, 'Clear the garage')
  await expect(stepCount(page)).toHaveText('3 of 3 done')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.goal-outcome-line')).toHaveCount(0)
})

// ONE-09 Read-only when not active, ONE-10 A step in a later week, ONE-11 A step from Today
test("a paused goal's steps are read-only; a later week's waits; from Today a step's sheet is a task's", async ({ page, seed }) => {
  const goalId = await garage(seed)
  const { wall, skip, bike } = await threeSteps(seed, goalId)
  await seed.place(skip, { week: WEEK, day: TODAY })
  await seed.task({ title: 'Fix the gate' }) // in the bank, for Swap
  await openApp(page)
  await page.getByRole('checkbox', { name: 'Book a skip' }).click()
  await expect(page.getByRole('checkbox', { name: 'Book a skip' })).toBeChecked()
  await seed.pause(goalId)

  await openGoal(page, 'Clear the garage')
  await expect(steps(page).getByRole('button', { name: '+ Add step' })).toHaveCount(0)
  const open = await openStep(page, 'Empty the left wall')
  await expect(open.getByRole('button', { name: 'Save' })).toHaveCount(0)
  await expect(open.getByRole('radio')).toHaveCount(0)
  await expect(open.locator('.order-row')).toHaveCount(0)
  await expect(open.getByRole('button', { name: 'Delete (made by mistake)' })).toBeVisible()
  await open.getByRole('button', { name: 'Cancel' }).click()
  const done = await openStep(page, 'Book a skip')
  await expect(done.getByRole('button', { name: 'Save' })).toHaveCount(0)
  await expect(done.getByRole('radio')).toHaveCount(0)
  await expect(done.getByRole('button', { name: /Delete|Not doing it/ })).toHaveCount(0)
  await done.getByRole('button', { name: 'Cancel' }).click()

  // ONE-10: resumed, a step on a day of next week can't be ticked until that week starts.
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(steps(page).getByRole('button', { name: '+ Add step' })).toBeVisible()
  await seed.planNextWeek('2026-12-21')
  await seed.place(wall, { week: '2026-12-21', day: '2026-12-23' })
  await openGoal(page, 'Clear the garage')
  await expect(steps(page).getByRole('checkbox', { name: 'Empty the left wall' })).toBeDisabled()

  // ONE-11: from Today, the sheet of a step is a task's: no Later, no Order, the goal linked.
  await seed.place(bike, { week: WEEK, day: TODAY })
  await goTo(page, 'Today')
  await page.getByRole('button', { name: 'Sell the bike', exact: true }).click()
  const fromToday = page.getByRole('dialog')
  await expect(fromToday.locator('.task-sheet-heading')).toHaveText('Added by you')
  await expect(fromToday.getByRole('button', { name: /^From Clear the garage/ })).toBeVisible()
  await expect(fromToday.getByRole('button', { name: 'Swap' })).toBeVisible()
  await expect(fromToday.getByRole('radio', { name: 'Later' })).toHaveCount(0)
  await expect(fromToday.locator('.order-row')).toHaveCount(0)
})
