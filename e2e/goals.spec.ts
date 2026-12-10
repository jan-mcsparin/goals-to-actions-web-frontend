import type { Locator, Page } from '@playwright/test'
import { expect, openApp, test } from './fixtures'
import { goTo, openAdd } from './screens'
import type { Seed } from './seed'

// Goals (GOAL-01 to 18, in ../docs/checks/02-goals.md). Every test starts on Wednesday 16 Dec 2026
// at 9 a.m. unless it says otherwise, with the aspiration "Be fit".
const TODAY = '2026-12-16'
const WEEK = '2026-12-14'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const back = (page: Page) => page.locator('.goal-top-row').getByRole('button').first()
const targetWeek = (page: Page) => page.locator('.goal-target-week')

/** The Add sheet's Goal tab, from the Aspirations tab. */
async function openGoalForm(page: Page) {
  await goTo(page, 'Aspirations')
  const add = await openAdd(page)
  await add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Goal' }).click()
  return add
}

type Building = { label: string; line: string; aspiration?: string; now?: string; howMany?: string; ofWhat?: string }

async function fillBuilding(add: Locator, goal: Building) {
  await add.getByRole('button', { name: 'Building' }).click()
  await add.getByRole('textbox', { name: 'Goal', exact: true }).fill(goal.label)
  await add.getByRole('textbox', { name: 'How you’ll know you’ve got there' }).fill(goal.line)
  await add.getByRole('group', { name: 'What’s this for?' }).getByText(goal.aspiration ?? 'None', { exact: true }).click()
  if (goal.now) await add.getByRole('textbox', { name: 'Where are you now? (optional)' }).fill(goal.now)
  if (goal.howMany) await add.getByRole('textbox', { name: 'How many a week' }).fill(goal.howMany)
  if (goal.ofWhat) await add.getByRole('textbox', { name: 'Of what' }).fill(goal.ofWhat)
}

const beStrong = (seed: Seed, aspirationId: string | null, more = {}) =>
  seed.goal({
    label: 'Be strong',
    measurableLine: 'bench 175, squat 350',
    type: 'building',
    aspirationId,
    baseline: 'bench 145, squat 275',
    weeklyTarget: { kind: 'count', sessions: 3, unit: 'lifting sessions' },
    ...more,
  })

async function sessionsOf(seed: Seed, goalId: string) {
  return (await seed.week(WEEK)).tasks.filter((task) => task.goalId === goalId)
}

const openOnes = async (seed: Seed, goalId: string) => (await sessionsOf(seed, goalId)).filter((task) => task.state === 'open')

/** A goal's page, from its row on the Aspirations tab. */
async function openGoal(page: Page, label: string) {
  await goTo(page, 'Aspirations')
  await page.locator('.goal-row', { hasText: label }).first().click()
  await expect(heading(page)).toHaveText(label)
}

// GOAL-01 The type comes first
test('the Goal tab asks the type first, then keeps it as segments that can change', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openGoalForm(page)

  await expect(add.getByText('What kind of goal?')).toBeVisible()
  const cards = add.locator('.goal-type-card')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(0)).toContainText('BuildingGet better at something, week by week: lift more, run faster, save more.')
  await expect(cards.nth(1)).toContainText('QuittingStop a habit and keep it stopped.')
  await expect(cards.nth(2)).toContainText('One-offFinish something once: a trip, a project, a move.')
  await expect(add.getByRole('textbox')).toHaveCount(0)

  await add.getByRole('button', { name: 'Building' }).click()
  const kinds = add.getByRole('group', { name: 'Kind of goal' })
  await expect(kinds.getByRole('button', { name: 'Building' })).toHaveAttribute('aria-pressed', 'true')
  await expect(add.locator('.goal-form-description')).toHaveText('Get better at something, week by week: lift more, run faster, save more.')
  await expect(add.getByRole('textbox', { name: 'Goal', exact: true })).toBeVisible()
  // No keyboard comes up: nothing to type into has the focus.
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(/INPUT|TEXTAREA/)

  await kinds.getByRole('button', { name: 'Quitting' }).click()
  await expect(kinds.getByRole('button', { name: 'Quitting' })).toHaveAttribute('aria-pressed', 'true')
  await expect(add.locator('.goal-form-description')).toHaveText('Stop a habit and keep it stopped.')
})

// GOAL-02 Each type's own fields and examples
test("each type shows its own fields, with its examples", async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openGoalForm(page)
  const field = (name: string) => add.getByRole('textbox', { name, exact: true })

  await add.getByRole('button', { name: 'Building' }).click()
  await expect(field('Goal')).toHaveAttribute('placeholder', 'Run 10k in under 50 minutes')
  await expect(field('How you’ll know you’ve got there')).toHaveAttribute('placeholder', 'A 10k in under 50:00')
  await expect(field('Where are you now? (optional)')).toHaveAttribute('placeholder', '10k in 58 minutes')
  await expect(field('How many a week')).toHaveValue('3')
  await expect(field('Of what')).toHaveAttribute('placeholder', 'runs')
  await expect(add).not.toContainText('Label:')

  const kinds = add.getByRole('group', { name: 'Kind of goal' })
  await kinds.getByRole('button', { name: 'Quitting' }).click()
  await expect(field('Goal')).toHaveAttribute('placeholder', 'No phone in bed')
  await expect(field('How you’ll know you’ve got there')).toHaveAttribute('placeholder', 'A month of nights without it')
  await expect(field('How often now? (optional)')).toHaveAttribute('placeholder', 'Most nights')
  await expect(add.getByLabel('Start date')).toBeVisible()
  await expect(field('How many a week')).toHaveCount(0)

  await kinds.getByRole('button', { name: 'One-off' }).click()
  await expect(field('Done when')).toHaveAttribute('placeholder', 'Home, with the photos')
  await expect(add.getByRole('textbox', { name: /now\?/ })).toHaveCount(0)
  await expect(add.getByRole('group', { name: 'Weekly target' })).toHaveCount(0)
})

// GOAL-03 The goal needs its finish line
test('Save waits for the finish line, and on a building goal for Of what', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openGoalForm(page)
  const save = add.getByRole('button', { name: 'Save' })

  await add.getByRole('button', { name: 'Building' }).click()
  await add.getByRole('textbox', { name: 'Goal', exact: true }).fill('Run more')
  await expect(save).toBeDisabled()
  await add.getByRole('textbox', { name: 'How you’ll know you’ve got there' }).fill('a 10k')
  await expect(save).toBeDisabled()
  await add.getByRole('textbox', { name: 'Of what' }).fill('runs')
  await expect(save).toBeEnabled()
})

// GOAL-04 A building goal with a count target
test("a building goal with a count saves to its page, and its sessions are spread from today", async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openGoalForm(page)

  await fillBuilding(add, { label: 'Be strong', line: 'bench 175, squat 350', aspiration: 'Be fit', now: 'bench 145, squat 275', ofWhat: 'lifting sessions' })
  await add.getByRole('button', { name: 'Save' }).click()

  await expect(add).toBeHidden()
  await expect(heading(page)).toHaveText('Be strong')
  await expect(page.getByText("Saved. Add milestones when you're ready.")).toBeVisible()
  await expect(page.locator('.goal-line')).toHaveText('bench 175, squat 350')
  await expect(back(page)).toHaveText('‹ Be fit')
  await expect(page.locator('.goal-aspiration')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Edit goal' })).toBeVisible()
  await expect(page.locator('.timeline-row.is-start')).toContainText('bench 145, squat 275')
  await expect(page.getByText(/Started at/)).toHaveCount(0)
  await expect(page.locator('.goal-target .goal-value')).toHaveText('3 lifting sessions')
  await expect(targetWeek(page)).toHaveText('This week: 0 of 3 lifting sessions')
  await expect(page.locator('main').getByRole('button').last()).toHaveText('Delete goal')
  await expect(page.locator('.goal-actions').getByRole('button')).toHaveText(['Pause', 'End goal'])

  const week = await seed.week(WEEK)
  const sessions = week.tasks.filter((task) => task.goalId !== null)
  expect(sessions.map((task) => task.title)).toEqual(['Lifting session', 'Lifting session', 'Lifting session'])
  const days = sessions.map((task) => task.plannedDay)
  expect(days.every((day) => day !== null && day >= TODAY)).toBe(true)
  expect(new Set(days).size).toBe(3)
})

// GOAL-04b Started late in the week
test.describe('on a Friday', () => {
  test.use({ now: '2026-12-18T09:00' })

  test('a goal started late fits one a day in what is left, says so, and leaves the others be', async ({ page, seed }) => {
    const fit = await seed.aspiration({ name: 'Be fit' })
    const strong = await beStrong(seed, fit)
    const strongDays = (await sessionsOf(seed, strong)).map((task) => task.plannedDay)
    await openApp(page)
    const add = await openGoalForm(page)

    await fillBuilding(add, { label: 'Swim', line: 'a mile without stopping', aspiration: 'Be fit', howMany: '5', ofWhat: 'swims' })
    await add.getByRole('button', { name: 'Save' }).click()

    await expect(
      page.getByText("Saved. 3 of 5 fit in what's left of this week, one a day. All 5 start Monday. Add milestones when you're ready."),
    ).toBeVisible()
    await expect(targetWeek(page)).toHaveText("This week: 0 of 5 swims · 3 fit in what's left")
    const swims = (await seed.week(WEEK)).tasks.filter((task) => task.title === 'Swim')
    expect(swims.map((task) => task.plannedDay).sort()).toEqual(['2026-12-18', '2026-12-19', '2026-12-20'])
    expect((await sessionsOf(seed, strong)).map((task) => task.plannedDay)).toEqual(strongDays)

    await page.reload()
    await expect(targetWeek(page)).toHaveText("This week: 0 of 5 swims · 3 fit in what's left")
  })
})

// GOAL-05 A building goal with an amount target
test('an amount target reads as its total over sessions, and its sessions take the goal name', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openGoalForm(page)

  await fillBuilding(add, { label: 'Run', line: '10k under 50 min', aspiration: 'Be fit', now: '5k' })
  await add.getByRole('radiogroup', { name: 'Kind of target' }).getByText('Amount', { exact: true }).click()
  await add.getByRole('textbox', { name: 'Total' }).fill('25')
  await add.getByRole('textbox', { name: 'Unit' }).fill('miles')
  await add.getByRole('textbox', { name: 'Sessions' }).fill('4')
  await add.getByRole('button', { name: 'Save' }).click()

  await expect(heading(page)).toHaveText('Run')
  await expect(page.locator('.goal-target .goal-value')).toHaveText('25 miles over 4 sessions')
  await expect(targetWeek(page)).toHaveText('This week: 0 of 25 miles')
  const runs = (await seed.week(WEEK)).tasks.filter((task) => task.goalId !== null)
  expect(runs).toHaveLength(4)
  expect(runs.every((task) => task.title === 'Run')).toBe(true)
})

// GOAL-06 No aspiration
test('a goal under no aspiration is listed under Other goals, and goes back to the tab', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openGoalForm(page)

  await fillBuilding(add, { label: 'Read more', line: '20 books a year', howMany: '2', ofWhat: 'reading sessions' })
  await add.getByRole('button', { name: 'Save' }).click()
  await expect(heading(page)).toHaveText('Read more')
  await expect(back(page)).toHaveText('‹ Aspirations')
  await back(page).click()

  await expect(heading(page)).toHaveText('Aspirations')
  await expect(page.getByRole('region', { name: 'Other goals' })).toContainText('Read more')
})

// GOAL-07 A new aspiration from the goal form
test('+ New aspiration makes the aspiration with the goal, last, with the goal under it', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openGoalForm(page)

  await fillBuilding(add, { label: 'Learn Spanish', line: 'a conversation in Madrid', aspiration: '+ New aspiration', ofWhat: 'lessons' })
  await add.getByRole('textbox', { name: 'Aspiration name' }).fill('Learn things')
  await add.getByRole('button', { name: 'Save' }).click()
  await expect(heading(page)).toHaveText('Learn Spanish')

  await goTo(page, 'Aspirations')
  await expect(page.locator('.aspiration-card-name > span:first-child')).toHaveText(['Be fit', 'Learn things'])
  await expect(page.locator('.aspiration-card', { hasText: 'Learn things' })).toContainText('Learn Spanish')
})

// GOAL-08 An optional deadline
test('a deadline saves and shows, and none before today can be picked', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openGoalForm(page)

  await fillBuilding(add, { label: 'Be strong', line: 'bench 175', aspiration: 'Be fit', ofWhat: 'lifting sessions' })
  const deadline = add.getByLabel('Deadline (optional)')
  await expect(deadline).toHaveAttribute('min', TODAY)
  await deadline.fill('2027-02-14')
  await add.getByRole('button', { name: 'Save' }).click()

  await expect(heading(page)).toHaveText('Be strong')
  await expect(page.getByRole('region', { name: 'Milestones' })).toContainText('Feb 14')
})

// GOAL-09 Change the weekly target
test('a higher target adds a session from today on, and nothing placed moves', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const strong = await beStrong(seed, fit)
  const before = (await sessionsOf(seed, strong)).map((task) => `${task.id}|${task.plannedDay}`)
  await openApp(page)
  await openGoal(page, 'Be strong')

  await page.getByRole('button', { name: /weekly target$/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Weekly target' })
  await sheet.getByRole('textbox', { name: 'How many a week' }).fill('4')
  await sheet.getByRole('button', { name: 'Save' }).click()

  await expect(targetWeek(page)).toHaveText('This week: 0 of 4 lifting sessions')
  await expect.poll(async () => (await sessionsOf(seed, strong)).length).toBe(4)
  const after = await sessionsOf(seed, strong)
  for (const kept of before) expect(after.map((task) => `${task.id}|${task.plannedDay}`)).toContain(kept)
  const added = after.find((task) => !before.some((kept) => kept.startsWith(task.id)))
  expect(added?.plannedDay ?? '').toMatch(/^\d{4}-/)
  expect(added!.plannedDay! >= TODAY).toBe(true)
})

test.describe('on a Saturday', () => {
  test.use({ now: '2026-12-19T09:00' })

  test("a target the days left can't hold says how many fit", async ({ page, seed }) => {
    const fit = await seed.aspiration({ name: 'Be fit' })
    await beStrong(seed, fit)
    await openApp(page)
    await openGoal(page, 'Be strong')

    await page.getByRole('button', { name: /weekly target$/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Weekly target' })
    await sheet.getByRole('textbox', { name: 'How many a week' }).fill('4')
    await sheet.getByRole('button', { name: 'Save' }).click()

    await expect(page.getByText("Saved. 2 of 4 fit in what's left of this week, one a day. All 4 start Monday.")).toBeVisible()
    await expect(targetWeek(page)).toHaveText("This week: 0 of 4 lifting sessions · 2 fit in what's left")
  })
})

// GOAL-09b A dropped session isn't replaced
test('a session dropped with Not this time still counts as one that fit, and none replaces it', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const strong = await beStrong(seed, fit)
  await openApp(page)

  await page.getByRole('button', { name: 'Lifting session', exact: true }).first().click()
  const taskSheet = page.getByRole('dialog')
  await expect(taskSheet.getByRole('button', { name: /^Delete/ })).toHaveCount(0)
  await taskSheet.getByRole('button', { name: 'Not this time' }).click()
  await page.getByRole('dialog', { name: /^Not this time for/ }).getByRole('button', { name: 'Not this time' }).click()
  await expect(page.getByRole('checkbox', { name: 'Lifting session' })).toHaveCount(0)

  await openGoal(page, 'Be strong')
  await expect(targetWeek(page)).toHaveText('This week: 0 of 3 lifting sessions')
  expect(await openOnes(seed, strong)).toHaveLength(2)

  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible()
  await expect(page.locator('main')).not.toContainText(/fits? in what's left/)
})

// GOAL-10 Pause and resume
test('pause sets its open sessions aside and says so; a tap undoes it; resume brings them back', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const strong = await beStrong(seed, fit)
  await openApp(page)
  await page.getByRole('checkbox', { name: 'Lifting session' }).click()
  await expect.poll(async () => (await sessionsOf(seed, strong)).filter((task) => task.state === 'done').length).toBe(1)
  await openGoal(page, 'Be strong')

  await page.getByRole('button', { name: 'Pause' }).click()
  const paused = page.getByText('Paused. Its 2 sessions left this week. Tap to undo.')
  await expect(paused).toBeVisible()
  await expect.poll(async () => (await openOnes(seed, strong)).length).toBe(0)
  expect((await sessionsOf(seed, strong)).filter((task) => task.state === 'done')).toHaveLength(1)

  await paused.click()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect.poll(async () => (await openOnes(seed, strong)).length).toBe(2)

  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(paused).toBeVisible()
  await goTo(page, 'Week')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This week')
  await expect(page.getByRole('region', { name: 'Progress' }).locator('.week-goal', { hasText: 'Be strong' })).toHaveCount(0)
  // Only the done one is left on a day.
  await expect(page.getByRole('region', { name: 'Days' }).getByText('Lifting session')).toHaveCount(1)
  await goTo(page, 'Today')
  await expect(page.getByRole('checkbox', { name: 'Lifting session' })).toHaveCount(1) // the done one stays

  await openGoal(page, 'Be strong')
  await expect(paused).toBeHidden({ timeout: 8000 })
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect.poll(async () => (await openOnes(seed, strong)).length).toBe(2)
  const days = (await openOnes(seed, strong)).map((task) => task.plannedDay)
  expect(days.every((day) => day !== null && day >= TODAY)).toBe(true)
  expect(new Set(days).size).toBe(2)
  await goTo(page, 'Week')
  await expect(page.getByRole('region', { name: 'Progress' }).locator('.week-goal', { hasText: 'Be strong' })).toHaveCount(1)
})

// GOAL-11 End it for now, and GOAL-12 Go again
test('ended for now it reads Not yet with its tasks set aside, and Go again brings it back as it was', async ({ page, seed }) => {
  const read = await seed.goal({ label: 'Read more', measurableLine: '20 books a year', type: 'building', baseline: '5 books a year', weeklyTarget: { kind: 'count', sessions: 2, unit: 'reading sessions' } })
  await openApp(page)
  await openGoal(page, 'Read more')

  await page.getByRole('button', { name: 'End goal' }).click()
  const end = page.getByRole('dialog', { name: 'End goal' })
  await expect(end).toContainText('5 books a year')
  await expect(end.getByRole('button')).toHaveText(['Cancel', 'End it for now', 'I reached it'])
  await end.getByRole('button', { name: 'End it for now' }).click()

  await expect(page.locator('.goal-outcome-line')).toHaveText('Not yet.')
  await expect.poll(async () => (await openOnes(seed, read)).length).toBe(0)
  await page.getByRole('button', { name: 'Go again' }).click()

  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(page.locator('.goal-target .goal-value')).toHaveText('2 reading sessions')
  await expect.poll(async () => (await openOnes(seed, read)).length).toBe(2)
})

// GOAL-13 Reach a goal, GOAL-14 Keep it going and GOAL-16 Reopen
test('reached, it offers Keep it going as a recurring item, and Reopen makes it active again', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const strong = await beStrong(seed, fit)
  await openApp(page)
  await openGoal(page, 'Be strong')

  await page.getByRole('button', { name: 'End goal' }).click()
  await page.getByRole('dialog', { name: 'End goal' }).getByRole('button', { name: 'I reached it' }).click()

  await expect(page.locator('.goal-outcome-line')).toHaveText(/^Reached.*Dec 16/)
  await expect(page.getByText('What’s next for Be fit?')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reopen' })).toBeVisible()
  await expect.poll(async () => (await openOnes(seed, strong)).length).toBe(0)

  await page.getByRole('button', { name: 'Keep it going' }).click()
  const add = page.getByRole('dialog', { name: 'Add' })
  await expect(add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Recurring' })).toHaveAttribute('aria-pressed', 'true')
  await expect(add.getByRole('textbox', { name: 'Name' })).toHaveValue('Be strong')
  await expect(add.getByLabel('Under an aspiration (optional)')).toHaveValue(fit)
  const repeats = add.getByRole('group', { name: 'Repeats', exact: true })
  await expect(repeats.getByRole('button', { pressed: true })).toHaveText('Fixed day')
  await expect(add.getByRole('group', { name: 'On', exact: true }).getByRole('button', { pressed: true })).toHaveText('Mon')
  await repeats.getByRole('button', { name: 'Flexible' }).click()
  await add.getByLabel('How often').selectOption({ label: '3 times a week' })
  await add.getByRole('button', { name: 'Save' }).click()
  await expect(add).toBeHidden()
  await expect(page.getByRole('button', { name: 'Keep it going' })).toBeVisible()

  await page.getByRole('button', { name: 'Reopen' }).click()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(page.locator('.goal-outcome-line')).toHaveCount(0)
  await expect(page.getByText('What’s next for Be fit?')).toHaveCount(0)

  await page.getByRole('button', { name: 'Be fit ›' }).click()
  await expect(heading(page)).toHaveText('Be fit')
  await expect(page.locator('main')).toContainText('Be strong')
  await expect(page.locator('main')).toContainText(/3 times a week/)
})

// GOAL-15 Keep it going only on reached building goals
test('a reached one-off or quitting goal offers no Keep it going', async ({ page, seed }) => {
  await seed.goal({ label: 'Trip to Yellowstone', measurableLine: 'Home, with the photos', type: 'oneOff' })
  await seed.goal({ label: 'No phone in bed', measurableLine: 'A month of nights without it', type: 'quitting', startDate: TODAY })
  await openApp(page)

  for (const label of ['Trip to Yellowstone', 'No phone in bed']) {
    await openGoal(page, label)
    await page.getByRole('button', { name: 'End goal' }).click()
    await page.getByRole('dialog', { name: 'End goal' }).getByRole('button', { name: 'I reached it' }).click()
    await expect(page.locator('.goal-outcome-line')).toHaveText(/^Reached/)
    await expect(page.getByRole('button', { name: 'Keep it going' })).toHaveCount(0)
  }
})

// GOAL-17 Aspiration link
test('the aspiration link opens it with back to Aspirations; opened from it, the goal goes back there', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  await beStrong(seed, fit)
  await openApp(page)
  await openGoal(page, 'Be strong')

  await page.getByRole('button', { name: 'Be fit ›' }).click()
  await expect(heading(page)).toHaveText('Be fit')
  await expect(page.getByRole('button', { name: /Aspirations/ }).first()).toHaveText('‹ Aspirations')

  await page.getByRole('button', { name: /Be strong/ }).first().click()
  await expect(heading(page)).toHaveText('Be strong')
  await expect(back(page)).toHaveText('‹ Be fit')
  await expect(page.locator('.goal-aspiration')).toHaveCount(0)
})

// GOAL-18 Edit a goal
test('Edit renames, moves and restarts a goal in place; the Start and Goal rows open it too', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const calm = await seed.aspiration({ name: 'Verification: Be calm' })
  const strong = await beStrong(seed, fit)
  await seed.milestone({ goalId: strong, measurableLine: 'bench 160', targetDate: '2027-01-29' })
  await openApp(page)
  await openGoal(page, 'Be strong')

  await page.getByRole('button', { name: 'Edit goal' }).click()
  const edit = page.getByRole('dialog')
  await expect(edit.getByRole('textbox', { name: 'Goal' })).toHaveValue('Be strong')
  await expect(edit).toContainText('Building goal. To change the type, end this goal and start a new one; its history stays.')
  await expect(edit.getByRole('button', { name: /Building|Quitting|One-off/ })).toHaveCount(0)
  await expect(edit.getByLabel('Deadline (optional)')).toHaveAttribute('min', '2027-01-29')
  await edit.getByLabel('Where you started').fill('')
  await expect(edit.getByLabel('Where you started')).toHaveAttribute('placeholder', '10k in 58 minutes')
  await edit.getByRole('textbox', { name: 'Goal' }).fill('Be stronger')
  await edit.getByLabel('What’s this for?').selectOption(calm)
  await edit.getByLabel('Where you started').fill('bench 150, squat 280')
  await edit.getByRole('button', { name: 'Save' }).click()

  await expect(heading(page)).toHaveText('Be stronger')
  await expect(page.getByRole('button', { name: 'Verification: Be calm ›' })).toBeVisible()
  await expect(page.locator('.timeline-row.is-start')).toContainText('bench 150, squat 280')
  expect(await openOnes(seed, strong)).toHaveLength(3)

  await page.locator('.timeline-row.is-start').getByRole('button').click()
  await expect(edit.getByRole('textbox', { name: 'Goal' })).toHaveValue('Be stronger')
  await edit.getByRole('button', { name: 'Cancel' }).click()
  await page.locator('.timeline-row.is-goal').getByRole('button').click()
  await expect(edit.getByRole('textbox', { name: 'Goal' })).toHaveValue('Be stronger')
})

test("a one-off goal's edit asks Done when, and a reached goal can still be edited", async ({ page, seed }) => {
  await seed.goal({ label: 'Trip to Yellowstone', measurableLine: 'Home, with the photos', type: 'oneOff' })
  await openApp(page)
  await openGoal(page, 'Trip to Yellowstone')

  await page.getByRole('button', { name: 'Edit goal' }).click()
  const edit = page.getByRole('dialog')
  await expect(edit.getByRole('textbox', { name: 'Done when' })).toHaveValue('Home, with the photos')
  await expect(edit.getByLabel('Where you started')).toHaveCount(0)
  await edit.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('button', { name: 'End goal' }).click()
  await page.getByRole('dialog', { name: 'End goal' }).getByRole('button', { name: 'I reached it' }).click()
  await expect(page.locator('.goal-outcome-line')).toHaveText(/^Reached/)
  await expect(page.getByRole('button', { name: 'Edit goal' })).toBeVisible()
})
