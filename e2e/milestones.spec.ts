import type { Page } from '@playwright/test'
import { expect, openApp, test } from './fixtures'
import { goTo, openGoal } from './screens'
import type { Seed } from './seed'

// Milestones and check-ins (MS-01 to 17, in ../docs/checks/03-milestones.md). Every test starts on
// Wednesday 16 Dec 2026 at 9 a.m., with "Be strong: bench 175" under "Be fit", from "bench 145",
// and a deadline 120 days ahead. The goal's first week (from Monday 14 Dec) is Wk 1.
const DEADLINE = '2027-04-15'
const IN_21_DAYS = '2027-01-06' // Wk 4
const IN_35_DAYS = '2027-01-20' // Wk 6
const IN_49_DAYS = '2027-02-03' // Wk 8
const IN_70_DAYS = '2027-02-24' // Wk 11

const beStrong = (seed: Seed) => seed.beStrong(3, { baseline: 'bench 145', deadline: DEADLINE })

/** Each row of the timeline, top to bottom, as it reads. */
const rows = (page: Page) => page.locator('.timeline-row')
const row = (page: Page, line: string) => page.locator('.timeline-row', { has: page.locator('.timeline-title', { hasText: line }) })
const titles = (page: Page) => page.locator('.timeline-row.is-milestone .timeline-title')
const count = (page: Page) => page.getByRole('region', { name: 'Milestones' }).locator('.goal-section-head span')
const nextCheckIn = (page: Page) => page.getByRole('region', { name: 'Next check-in' })
const notYetCard = (page: Page) => page.getByRole('region', { name: 'Not yet' })
const latest = (page: Page) => page.locator('.goal-started')

/** Check in on Next, from the Next check-in section. */
async function checkIn(page: Page, result: string, outcome: 'Hit it' | 'Not yet') {
  await nextCheckIn(page).getByRole('button', { name: 'Check in' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('textbox', { name: 'Result (optional)' }).fill(result)
  await sheet.getByRole('button', { name: outcome }).click()
  return sheet
}

/** Three milestones on the goal: 155 in 21 days, 165 in 49, 170 in 70 (or undated). */
async function threeMilestones(seed: Seed, goalId: string, lastDate: string | null = IN_70_DAYS) {
  const ids = {
    m155: await seed.milestone({ goalId, measurableLine: 'bench 155', targetDate: IN_21_DAYS }),
    m165: await seed.milestone({ goalId, measurableLine: 'bench 165', targetDate: IN_49_DAYS }),
    m170: await seed.milestone({ goalId, measurableLine: 'bench 170', targetDate: lastDate }),
  }
  return ids
}

// MS-01 No milestones yet, MS-02 Add milestones, MS-03 Next check-in, MS-04 A milestone row
test('milestones added in any order run by date, and only Next can be checked in', async ({ page, seed }) => {
  await beStrong(seed)
  await openApp(page)
  await openGoal(page, 'Be strong')

  await expect(rows(page).locator('.timeline-title')).toHaveText(['Start', 'bench 175'])
  await expect(count(page)).toHaveText('0 of 1 hit')
  await expect(nextCheckIn(page).locator('.goal-value')).toHaveText('bench 175')

  const add = async (line: string, date?: string) => {
    await page.getByRole('button', { name: '+ Add milestone' }).click()
    const sheet = page.getByRole('dialog', { name: 'New milestone' })
    await sheet.getByRole('textbox', { name: 'Measurable line' }).fill(line)
    if (date) await sheet.getByLabel('Date (optional)').fill(date)
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(sheet).toBeHidden()
  }
  await add('bench 165', IN_49_DAYS)

  // A date after the deadline isn't accepted.
  await page.getByRole('button', { name: '+ Add milestone' }).click()
  const late = page.getByRole('dialog', { name: 'New milestone' })
  await late.getByRole('textbox', { name: 'Measurable line' }).fill('bench 180')
  await late.getByLabel('Date (optional)').fill('2027-05-01')
  await expect(late.getByRole('button', { name: 'Save' })).toBeDisabled()
  await late.getByRole('button', { name: 'Cancel' }).click()

  await add('bench 170')
  await add('bench 155', IN_21_DAYS)

  await expect(titles(page)).toHaveText(['bench 155', 'bench 165', 'bench 170'])
  await expect(row(page, 'bench 155').locator('.timeline-detail')).toHaveText(/^Wk 4 · Jan 6/)
  await expect(row(page, 'bench 165').locator('.timeline-detail')).toHaveText(/^Wk 8 · Feb 3/)
  await expect(row(page, 'bench 170').locator('.timeline-detail')).toHaveText('No date')
  await expect(count(page)).toHaveText('0 of 4 hit')

  // MS-03
  await expect(nextCheckIn(page).locator('.goal-value')).toHaveText('bench 155')
  await expect(nextCheckIn(page).locator('.goal-note')).toHaveText(/Jan 6/)
  await expect(nextCheckIn(page).getByRole('button', { name: 'Check in' })).toBeVisible()

  // MS-04: Next's sheet leads with Check in; a later one has none.
  await row(page, 'bench 155').click()
  const first = page.getByRole('dialog', { name: 'Milestone 1 of 4' })
  await expect(first.getByRole('button').first()).toHaveText('Cancel')
  await expect(first.locator('form').getByRole('button').first()).toHaveText('Check in')
  await expect(first.getByRole('textbox', { name: 'Measurable line' })).toHaveValue('bench 155')
  await expect(first.getByLabel('Date (optional)')).toHaveValue(IN_21_DAYS)
  await expect(first).toContainText('Milestones run in date order.')
  await expect(first.getByRole('button', { name: 'Delete milestone' })).toBeVisible()
  await expect(first.getByRole('button', { name: 'Save' })).toBeVisible()
  await first.getByRole('button', { name: 'Cancel' }).click()
  await expect(first).toBeHidden()

  await row(page, 'bench 165').click()
  const second = page.getByRole('dialog', { name: 'Milestone 2 of 4' })
  await expect(second.getByRole('textbox', { name: 'Measurable line' })).toHaveValue('bench 165')
  await expect(second.getByRole('button', { name: 'Check in' })).toHaveCount(0)
  await second.getByRole('button', { name: 'Cancel' }).click()

  await row(page, 'bench 170').click()
  const undated = page.getByRole('dialog', { name: 'Milestone 3 of 4' })
  await expect(undated).toContainText('No date: choose where it sits on the timeline.')
  await expect(undated.locator('.order-row')).toContainText('3rd of 4')
  await expect(undated.getByRole('button', { name: 'Move up' })).toBeEnabled()
  await expect(undated.getByRole('button', { name: 'Move down' })).toBeDisabled()
})

// MS-05 Hit it, MS-06 Not yet, MS-07 The card stays until a choice
test('Hit it moves Next on; Not yet leaves a quiet card that stays until a choice', async ({ page, seed }) => {
  const goalId = await beStrong(seed)
  await threeMilestones(seed, goalId)
  await openApp(page)
  await openGoal(page, 'Be strong')

  const hit = await checkIn(page, 'bench 157', 'Hit it')
  await expect(hit).toBeHidden()
  await expect(nextCheckIn(page).getByRole('status')).toHaveText('Milestone hit: bench 155')
  await expect(nextCheckIn(page).locator('.goal-value')).toHaveText('bench 165')
  await expect(count(page)).toHaveText('1 of 4 hit')
  await expect(latest(page)).toHaveText(/^Latest: bench 157/)
  await expect(page.locator('.timeline-row.is-start .timeline-detail')).toHaveText('bench 145')

  // MS-06: the sheet stays, with the progress and three ways forward in place of the form.
  const sheet = await checkIn(page, 'bench 160', 'Not yet')
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('textbox')).toHaveCount(0)
  await expect(sheet).toContainText('You started at “bench 145”. Now: “bench 160”.')
  await expect(sheet.getByRole('button')).toHaveText(['Keep the date', 'Move the date', 'Adjust the milestone'])
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()

  await expect(nextCheckIn(page).locator('.goal-value')).toHaveText('bench 165')
  await expect(notYetCard(page)).toContainText('bench 165')
  await expect(latest(page)).toHaveText(/^Latest: bench 160/)
  await expect(page.locator('main')).not.toContainText(/missed|behind|failed|overdue|late\b/i)

  // Not yet again, then Move the date from the sheet: it opens in its place; Cancel keeps the card.
  const again = await checkIn(page, 'bench 161', 'Not yet')
  await again.getByRole('button', { name: 'Move the date' }).click()
  const move = page.getByRole('dialog', { name: 'Move the date' })
  await expect(move).toBeVisible()
  await move.getByRole('button', { name: 'Cancel' }).click()
  await expect(move).toBeHidden()
  await expect(notYetCard(page)).toBeVisible()

  // MS-07: away and back, still there; and only on this page.
  await goTo(page, 'Today')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Today/)
  await expect(page.locator('main')).not.toContainText('Not yet')
  await openGoal(page, 'Be strong')
  await expect(notYetCard(page)).toContainText('bench 165')
})

// MS-10 Keep the date, Adjust the milestone; MS-17 Edit a not-yet milestone
test('Keep the date and Adjust each clear the card; editing a not-yet line keeps it', async ({ page, seed }) => {
  const goalId = await beStrong(seed)
  const { m155, m165 } = await threeMilestones(seed, goalId)
  await seed.checkIn({ goalId, milestoneId: m155, outcome: 'hit', result: 'bench 157' })
  await seed.checkIn({ goalId, milestoneId: m165, outcome: 'notYet', result: 'bench 160' })
  await openApp(page)
  await openGoal(page, 'Be strong')
  await expect(notYetCard(page)).toBeVisible()

  // MS-17: the not-yet milestone's own sheet says so; a new line keeps it not yet, and no date moves.
  await row(page, 'bench 165').click()
  const edit = page.getByRole('dialog', { name: 'Milestone 2 of 4' })
  await expect(edit).toContainText("Not yet at the last check-in. It stays Next until it's hit.")
  await edit.getByRole('textbox', { name: 'Measurable line' }).fill('bench 164')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(edit).toBeHidden()
  await expect(row(page, 'bench 164').locator('.timeline-status')).toHaveText('Not yet · Next')
  await expect(notYetCard(page)).toContainText('bench 164')
  await expect(row(page, 'bench 164').locator('.timeline-detail')).toHaveText(/^Wk 8 · Feb 3/)
  await expect(row(page, 'bench 170').locator('.timeline-detail')).toHaveText(/^Wk 11 · Feb 24/)

  // MS-10 Keep the date: the card goes, the date stays.
  await notYetCard(page).getByRole('button', { name: 'Keep the date' }).click()
  await expect(notYetCard(page)).toBeHidden()
  await expect(row(page, 'bench 164').locator('.timeline-status')).toHaveCount(0)
  await expect(row(page, 'bench 164').locator('.timeline-detail')).toHaveText(/^Wk 8 · Feb 3/)

  // Adjust: the line changes, the card goes.
  await checkIn(page, 'bench 161', 'Not yet')
  await page.getByRole('dialog').getByRole('button', { name: 'Adjust the milestone' }).click()
  const adjust = page.getByRole('dialog', { name: 'Adjust the milestone' })
  await adjust.getByRole('textbox', { name: 'Measurable line' }).fill('bench 163')
  await adjust.getByRole('button', { name: 'Save' }).click()
  await expect(adjust).toBeHidden()
  await expect(notYetCard(page)).toBeHidden()
  await expect(titles(page)).toHaveText(['bench 155', 'bench 163', 'bench 170'])
})

// MS-08 Move the date pushes later ones out, MS-09 Capped at the deadline
test('moving a not-yet date moves the later ones by as much, up to the deadline', async ({ page, seed }) => {
  const goalId = await beStrong(seed)
  const { m155, m165 } = await threeMilestones(seed, goalId, null)
  await seed.checkIn({ goalId, milestoneId: m155, outcome: 'hit', result: 'bench 157' })
  await seed.checkIn({ goalId, milestoneId: m165, outcome: 'notYet', result: 'bench 160' })
  await openApp(page)
  await openGoal(page, 'Be strong')

  // "bench 170" gets its date from its row's sheet first.
  await row(page, 'bench 170').click()
  const dating = page.getByRole('dialog', { name: 'Milestone 3 of 4' })
  await dating.getByLabel('Date (optional)').fill(IN_70_DAYS)
  await dating.getByRole('button', { name: 'Save' }).click()
  await expect(dating).toBeHidden()
  await expect(row(page, 'bench 170').locator('.timeline-detail')).toHaveText(/^Wk 11 · Feb 24/)

  const moveTo = async (date: string) => {
    await notYetCard(page).getByRole('button', { name: 'Move the date' }).click()
    const move = page.getByRole('dialog', { name: 'Move the date' })
    await expect(move).toContainText('Later milestones move by the same amount, up to the deadline.')
    await move.getByLabel('New date').fill(date)
    await move.getByRole('button', { name: 'Save' }).click()
    await expect(move).toBeHidden()
  }
  await moveTo('2027-02-17') // 14 days later
  await expect(row(page, 'bench 165').locator('.timeline-detail')).toHaveText(/^Wk 10 · Feb 17/)
  await expect(row(page, 'bench 170').locator('.timeline-detail')).toHaveText(/^Wk 13 · Mar 10/)
  await expect(notYetCard(page)).toBeHidden()
  await expect(row(page, 'bench 165').locator('.timeline-status')).toHaveCount(0)

  // MS-09: 43 days later would take "bench 170" to Apr 22, past the deadline; it stops on it.
  await checkIn(page, 'bench 161', 'Not yet')
  await page.keyboard.press('Escape')
  await moveTo('2027-04-01')
  await expect(row(page, 'bench 165').locator('.timeline-detail')).toHaveText(/Apr 1\b/)
  await expect(row(page, 'bench 170').locator('.timeline-detail')).toHaveText(/Apr 15\b/)
})

// MS-15 Edit a date from the sheet
test("a new date from a milestone's sheet re-sorts it and moves no other", async ({ page, seed }) => {
  const goalId = await beStrong(seed)
  await threeMilestones(seed, goalId)
  await openApp(page)
  await openGoal(page, 'Be strong')

  await row(page, 'bench 170').click()
  const sheet = page.getByRole('dialog', { name: 'Milestone 3 of 4' })
  await sheet.getByLabel('Date (optional)').fill(IN_35_DAYS)
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()

  await expect(titles(page)).toHaveText(['bench 155', 'bench 170', 'bench 165'])
  await expect(row(page, 'bench 155').locator('.timeline-detail')).toHaveText(/^Wk 4 · Jan 6/)
  await expect(row(page, 'bench 170').locator('.timeline-detail')).toHaveText(/^Wk 6 · Jan 20/)
  await expect(row(page, 'bench 165').locator('.timeline-detail')).toHaveText(/^Wk 8 · Feb 3/)
})

// MS-16 Order an undated milestone (and MS-03's undated Next)
test('an undated milestone takes the place Order gives it, no higher than a hit one', async ({ page, seed }) => {
  const goalId = await beStrong(seed)
  const { m155 } = await threeMilestones(seed, goalId)
  await seed.checkIn({ goalId, milestoneId: m155, outcome: 'hit', result: 'bench 157' })
  await openApp(page)
  await openGoal(page, 'Be strong')

  await page.getByRole('button', { name: '+ Add milestone' }).click()
  const sheet = page.getByRole('dialog', { name: 'New milestone' })
  await sheet.getByRole('textbox', { name: 'Measurable line' }).fill('bench 150')
  const order = sheet.locator('.order-row > div > p')
  const up = sheet.getByRole('button', { name: 'Move up' })
  await expect(order).toHaveText('4th of 5')
  await up.click()
  await expect(order).toHaveText('3rd of 5')
  await up.click()
  await expect(order).toHaveText('2nd of 5')
  // Just below the hit one, it goes no higher.
  await expect(up).toBeDisabled()

  // A date hides Order; cleared, Order is back.
  await sheet.getByLabel('Date (optional)').fill(IN_35_DAYS)
  await expect(order).toHaveCount(0)
  await sheet.getByLabel('Date (optional)').fill('')
  await expect(order).toBeVisible()
  while (await up.isEnabled()) await up.click()
  await expect(order).toHaveText('2nd of 5')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()

  await expect(titles(page)).toHaveText(['bench 155', 'bench 150', 'bench 165', 'bench 170'])
  // First of the upcoming ones, it's Next: whenever the person chooses.
  await expect(nextCheckIn(page).locator('.goal-value')).toHaveText('bench 150')
  await expect(nextCheckIn(page).locator('.goal-note')).toHaveText('Whenever you choose')
})

// MS-11 The goal is the final milestone, MS-12 Passed on the way
test('the goal is checked in on last, and an ended goal passes its milestones on the way', async ({ page, seed }) => {
  const goalId = await beStrong(seed)
  const milestoneId = await seed.milestone({ goalId, measurableLine: 'bench 155', targetDate: IN_21_DAYS })
  await seed.checkIn({ goalId, milestoneId, outcome: 'hit', result: 'bench 157' })
  const other = await seed.goal({ label: 'Run far', measurableLine: 'a half marathon', type: 'building', weeklyTarget: { kind: 'count', sessions: 2, unit: 'runs' } })
  await seed.milestone({ goalId: other, measurableLine: 'a 10k', targetDate: IN_21_DAYS })
  await seed.milestone({ goalId: other, measurableLine: 'a 15k', targetDate: IN_49_DAYS })
  await openApp(page)
  await openGoal(page, 'Be strong')

  // Not yet on the goal keeps it going, with the result as Latest and no card.
  await expect(nextCheckIn(page).locator('.goal-value')).toHaveText('bench 175')
  const notYet = await checkIn(page, 'bench 170', 'Not yet')
  await expect(notYet).toBeHidden()
  await expect(notYetCard(page)).toHaveCount(0)
  await expect(latest(page)).toHaveText(/^Latest: bench 170/)
  await expect(page.locator('.goal-outcome-line')).toHaveCount(0)

  // Hit it on the goal reaches it, as End goal → I reached it does.
  await checkIn(page, 'bench 175', 'Hit it')
  await expect(page.locator('.goal-outcome-line')).toHaveText(/^Reached.*Dec 16/)
  await expect(row(page, 'bench 175').locator('.timeline-status')).toHaveText('Reached')
  await expect(nextCheckIn(page)).toHaveCount(0)

  // MS-12
  await openGoal(page, 'Run far')
  await page.getByRole('button', { name: 'End goal' }).click()
  await page.getByRole('dialog', { name: 'End goal' }).getByRole('button', { name: 'I reached it' }).click()
  await expect(page.locator('.goal-outcome-line')).toHaveText(/^Reached/)
  await expect(page.locator('.timeline-row.is-milestone .timeline-status')).toHaveText(['Passed on the way', 'Passed on the way'])
})

// MS-13 The timeline condenses past four
test('past four milestones the timeline folds, and stays as left for that goal', async ({ page, seed }) => {
  const goalId = await beStrong(seed)
  const dates = ['2026-12-30', '2027-01-13', '2027-01-27', '2027-02-10', '2027-02-24', '2027-03-10']
  const ids: string[] = []
  for (const [index, targetDate] of dates.entries()) {
    ids.push(await seed.milestone({ goalId, measurableLine: `bench ${150 + index * 4}`, targetDate }))
  }
  await seed.checkIn({ goalId, milestoneId: ids[0], outcome: 'hit', result: 'bench 150' })
  await seed.checkIn({ goalId, milestoneId: ids[1], outcome: 'hit', result: 'bench 154' })
  await openApp(page)
  await openGoal(page, 'Be strong')

  // The latest hit, Next and the goal show; the runs around them fold.
  const folded = ['Start and 1 hit milestone', 'bench 154', 'bench 158', '3 more: Wk 9, Wk 11, Wk 13', 'bench 175']
  const shown = page.locator('.timeline-fold, .timeline-row:not(.is-start) .timeline-title')
  await expect(shown).toHaveText(folded)
  await expect(page.getByRole('button', { name: 'Show all 7' })).toBeVisible()

  await page.getByRole('button', { name: '3 more: Wk 9, Wk 11, Wk 13' }).click()
  await expect(titles(page)).toHaveCount(6)
  await page.getByRole('button', { name: 'Show less' }).click()
  await expect(shown).toHaveText(folded)

  await page.getByRole('button', { name: 'Show all 7' }).click()
  await expect(titles(page)).toHaveCount(6)
  await goTo(page, 'Today')
  await openGoal(page, 'Be strong')
  await expect(titles(page)).toHaveCount(6)
  await expect(page.getByRole('button', { name: 'Show less' })).toBeVisible()
})

// MS-14 Delete a milestone
test('Delete milestone asks once, Cancel first, and the count follows', async ({ page, seed }) => {
  const goalId = await beStrong(seed)
  await threeMilestones(seed, goalId)
  await openApp(page)
  await openGoal(page, 'Be strong')
  await expect(count(page)).toHaveText('0 of 4 hit')

  await row(page, 'bench 165').click()
  await page.getByRole('dialog', { name: 'Milestone 2 of 4' }).getByRole('button', { name: 'Delete milestone' }).click()
  const ask = page.getByRole('dialog', { name: 'Delete this milestone? Its check-ins go with it.' })
  await expect(ask.getByRole('button')).toHaveText(['Cancel', 'Delete'])
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(titles(page)).toHaveText(['bench 155', 'bench 165', 'bench 170'])

  await row(page, 'bench 165').click()
  await page.getByRole('dialog', { name: 'Milestone 2 of 4' }).getByRole('button', { name: 'Delete milestone' }).click()
  await page.getByRole('dialog', { name: 'Delete this milestone? Its check-ins go with it.' }).getByRole('button', { name: 'Delete' }).click()
  await expect(titles(page)).toHaveText(['bench 155', 'bench 170'])
  await expect(count(page)).toHaveText('0 of 3 hit')
})
