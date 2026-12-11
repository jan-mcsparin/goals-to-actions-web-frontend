import type { Locator, Page } from '@playwright/test'
import { expect, openApp, reloadApp, test } from './fixtures'
import { goTo, openAdd, openGoal } from './screens'
import type { Seed } from './seed'

// Every test starts on Wednesday 16 Dec 2026 at 9 a.m. (the fixtures' `now`).
const TODAY = '2026-12-16'
const WEEK = '2026-12-14'

const taskRows = (page: Page) => page.getByRole('checkbox')
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const sheet = (page: Page) => page.getByRole('dialog')
const onServer = async (seed: Seed, title: string) => (await seed.week(WEEK)).tasks.find((task) => task.title === title)

async function openSheet(page: Page, title: string) {
  await page.getByRole('button', { name: title, exact: true }).click()
  await expect(sheet(page)).toBeVisible()
}

// TODAY-01 An empty Today
test('a fresh user sees a calm empty day', async ({ page }) => {
  await openApp(page)

  await expect(page.getByText('Nothing planned today. The day is yours.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pull from bank' })).toBeVisible()
  await expect(page.getByText('Start with what matters to you')).toBeVisible()
  await expect(page.getByText(/of 0 done/)).toHaveCount(0)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
})

// TODAY-02 The day in order
test('timed tasks come first in time order, then the rest, then free time', async ({ page, seed }) => {
  await seed.task({ title: 'Fill out my ballot', day: TODAY })
  await seed.task({ title: 'Pick up the parcel', day: TODAY, timeOfDay: { kind: 'by', time: '15:00' } })
  await seed.task({ title: 'Call the bank', day: TODAY, timeOfDay: { kind: 'at', time: '11:00' } })

  await openApp(page)

  await expect(heading(page)).toHaveText('Today · Wednesday')
  await expect(page.getByText('0 of 3 done')).toBeVisible()
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expect(taskRows(page).nth(0)).toHaveAccessibleName('Call the bank')
  await expect(taskRows(page).nth(1)).toHaveAccessibleName('Pick up the parcel')
  await expect(taskRows(page).nth(2)).toHaveAccessibleName('Fill out my ballot')
  await expect(page.getByRole('button', { name: 'Call the bank', exact: true })).toContainText(/at 11/)
  await expect(page.getByText('Free time')).toBeVisible()
})

// TODAY-05 Check off and undo
test('check off and undo', async ({ page, seed }) => {
  await seed.task({ title: 'Call the bank', day: TODAY, timeOfDay: { kind: 'at', time: '11:00' } })
  await seed.task({ title: 'Fill out my ballot', day: TODAY })
  await seed.task({ title: 'Water the plants', day: TODAY })
  await openApp(page)
  await expect(taskRows(page)).toHaveCount(3)
  const ballot = page.getByRole('checkbox', { name: 'Fill out my ballot' })

  await ballot.click()

  await expect(ballot).toBeChecked()
  await expect(page.getByText('1 of 3 done')).toBeVisible()
  await expect(taskRows(page).last()).toHaveAccessibleName('Fill out my ballot')

  await ballot.click()

  await expect(ballot).not.toBeChecked()
  await expect(page.getByText('0 of 3 done')).toBeVisible()
  await expect(taskRows(page).nth(1)).toHaveAccessibleName('Fill out my ballot')
})

// TODAY-10 Pull from bank
test('a task pulled from the bank joins today', async ({ page, seed }) => {
  await seed.task({ title: 'Return library book' })
  await openApp(page)

  await page.getByRole('button', { name: 'Pull from bank' }).click()
  await sheet(page).getByRole('button', { name: 'Return library book' }).click()

  await expect(page.getByRole('checkbox', { name: 'Return library book' })).toBeVisible()
  await expect.poll(async () => (await onServer(seed, 'Return library book'))?.plannedDay).toBe(TODAY)
})

// TODAY-11 Back to bank
test('a task sent back to the bank leaves today, and nothing else moves', async ({ page, seed }) => {
  await seed.task({ title: 'Call the bank', day: TODAY, timeOfDay: { kind: 'at', time: '11:00' } })
  await seed.task({ title: 'Return library book', day: TODAY })
  await seed.task({ title: 'Fill out my ballot', day: TODAY })
  await openApp(page)

  await openSheet(page, 'Return library book')
  // Tapping the name opens the sheet; it never checks the task off.
  expect((await onServer(seed, 'Return library book'))?.state).toBe('open')
  await sheet(page).getByText('In the bank', { exact: true }).click()
  await expect(sheet(page).getByRole('radio', { name: 'In the bank' })).toBeChecked()
  await sheet(page).getByRole('button', { name: 'Save' }).click()

  await expect(page.getByText("In this week's bank.")).toBeVisible()
  await expect(taskRows(page)).toHaveCount(2)
  await expect(taskRows(page).first()).toHaveAccessibleName('Call the bank')
  await expect(taskRows(page).last()).toHaveAccessibleName('Fill out my ballot')
  await expect.poll(async () => (await onServer(seed, 'Return library book'))?.plannedDay).toBeNull()
})

// TODAY-12 Swap
test('a swap puts the bank task in its place and the other in the bank', async ({ page, seed }) => {
  await seed.task({ title: 'Fill out my ballot', day: TODAY })
  await seed.task({ title: 'Return library book' })
  await openApp(page)

  await openSheet(page, 'Fill out my ballot')
  await sheet(page).getByRole('button', { name: 'Swap' }).click()
  await sheet(page).getByRole('button', { name: 'Return library book' }).click()

  await expect(sheet(page)).toBeHidden()
  await expect(page.getByText(/^Swapped: /)).toBeVisible()
  await expect(taskRows(page)).toHaveCount(1)
  await expect(taskRows(page).first()).toHaveAccessibleName('Return library book')
  await expect.poll(async () => (await onServer(seed, 'Fill out my ballot'))?.plannedDay).toBeNull()
})

// TODAY-13a Rename and set a time
test('a rename and a time show at once', async ({ page, seed }) => {
  await seed.task({ title: 'Fill out my ballot', day: TODAY })
  await openApp(page)

  await openSheet(page, 'Fill out my ballot')
  const save = sheet(page).getByRole('button', { name: 'Save' })
  await expect(save).toBeDisabled()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Mail my ballot')
  await sheet(page).getByLabel('Time (optional)').fill('14:30')
  await sheet(page).getByRole('combobox', { name: 'By or at' }).selectOption('by')
  await save.click()

  await expect(page.getByText('Saved.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mail my ballot', exact: true })).toContainText(/by 2:30/)
  await expect.poll(async () => (await onServer(seed, 'Mail my ballot'))?.plannedDay).toBe(TODAY)
})

// TODAY-13b Move to another day
test('a task moved three days ahead leaves today', async ({ page, seed }) => {
  await seed.task({ title: 'Call the bank', day: TODAY, timeOfDay: { kind: 'at', time: '11:00' } })
  await openApp(page)

  await openSheet(page, 'Call the bank')
  await sheet(page).getByLabel('Day', { exact: true }).fill('2026-12-19')
  await sheet(page).getByRole('button', { name: 'Save' }).click()

  const moved = page.getByText(/^Moved to .*Dec 19\.$/)
  await expect(moved).toBeVisible()
  await expect(taskRows(page)).toHaveCount(0)
  await expect.poll(async () => (await onServer(seed, 'Call the bank'))?.plannedDay).toBe('2026-12-19')

  await moved.click() // the message opens that day
  await expect(heading(page)).toHaveText(/^Saturday · /)
  await expect(page.getByRole('checkbox', { name: 'Call the bank' })).toBeVisible()
})

// TODAY-15 Today only changes because of you
test('new recurring work is placed from today on, and nothing on today moves', async ({ page, seed }) => {
  await seed.task({ title: 'Call the bank', day: TODAY, timeOfDay: { kind: 'at', time: '11:00' } })
  await openApp(page)
  await expect(taskRows(page)).toHaveCount(1)

  const stretch = await seed.item({ name: 'Stretch', schedule: { kind: 'flexible', times: 3, period: 'week' }, startsOn: TODAY })
  const read = await seed.goal({
    label: 'Read',
    measurableLine: 'Read 2 evenings a week',
    type: 'building',
    weeklyTarget: { kind: 'count', sessions: 2, unit: 'evenings' },
  })
  await reloadApp(page)

  // What was on today stays, first; at most one from each new item or goal joins it.
  await expect(taskRows(page).first()).toHaveAccessibleName('Call the bank')
  const week = await seed.week(WEEK)
  expect(week.tasks.find((task) => task.title === 'Call the bank')?.plannedDay).toBe(TODAY)
  const placed = week.tasks.filter((task) => task.recurringItemId === stretch || task.goalId === read)
  expect(placed).toHaveLength(5)
  for (const task of placed) expect(task.plannedDay !== null && task.plannedDay >= TODAY).toBe(true)
  const perDay = new Map<string, number>()
  for (const task of placed) {
    const key = `${task.recurringItemId ?? task.goalId}|${task.plannedDay}`
    perDay.set(key, (perDay.get(key) ?? 0) + 1)
  }
  expect(Math.max(...perDay.values())).toBe(1)
  const onToday = placed.filter((task) => task.plannedDay === TODAY).length
  await expect(taskRows(page)).toHaveCount(1 + onToday)
})

// The checks' setup: Be strong (3 lifting sessions) and Run (25 miles over 4 sessions), both under
// Be fit; "Call the bank" at 11 a.m., "Fill out my ballot" and "Book a gym class" (for Be strong)
// on today; "Return library book" in the bank.
async function setUp(seed: Seed) {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const strong = await seed.goal({
    label: 'Be strong',
    measurableLine: 'bench 175',
    type: 'building',
    aspirationId: fit,
    weeklyTarget: { kind: 'count', sessions: 3, unit: 'lifting sessions' },
  })
  const run = await seed.goal({
    label: 'Run',
    measurableLine: '10k',
    type: 'building',
    aspirationId: fit,
    weeklyTarget: { kind: 'amount', sessions: 4, amount: 25, unit: 'miles' },
  })
  await seed.task({ title: 'Call the bank', day: TODAY, timeOfDay: { kind: 'at', time: '11:00' } })
  await seed.task({ title: 'Fill out my ballot', day: TODAY })
  await seed.task({ title: 'Book a gym class', day: TODAY, goalId: strong })
  await seed.task({ title: 'Return library book' })
  return { fit, strong, run }
}

const row = (page: Page, title: string) => page.locator('.task-item', { has: page.getByRole('button', { name: title, exact: true }) })
const subline = (page: Page, title: string) => row(page, title).locator('.task-subline')

/** A session of the goal on today: one the server put there, or one moved there, as the check
 * says ("pull one onto today first"). */
async function sessionToday(seed: Seed, goalId: string) {
  const sessions = (await seed.week(WEEK)).tasks.filter((task) => task.goalId === goalId && task.origin === 'weeklyTarget')
  const today = sessions.find((task) => task.plannedDay === TODAY)
  if (today) return today
  const later = sessions.find((task) => task.state === 'open')
  expect(later, 'an open session of the goal this week').toBeTruthy()
  await seed.place(later!.id, { week: WEEK, day: TODAY })
  return later!
}

// TODAY-03 Each task says what it serves
test('each task names the goal and aspiration it serves, and no more', async ({ page, seed }) => {
  const { strong, run } = await setUp(seed)
  const lifting = await sessionToday(seed, strong)
  const running = await sessionToday(seed, run)
  await seed.goal({ label: 'Read', measurableLine: '2 evenings a week', type: 'building', weeklyTarget: { kind: 'count', sessions: 7, unit: 'evenings' } })
  await openApp(page)

  await expect(subline(page, 'Book a gym class')).toHaveText('Be strong · Be fit')
  await expect(subline(page, 'Call the bank')).toHaveCount(0)
  await expect(subline(page, 'Fill out my ballot')).toHaveCount(0)
  await expect(subline(page, lifting.title).first()).toHaveText('Be strong · Be fit')
  await expect(subline(page, running.title)).toHaveText('Be fit')
  await expect(subline(page, 'Evening')).toHaveText('Read')
})

// TODAY-06 Progress updates on Week
test("a checked-off session counts on Week, with a pacing line and no warning", async ({ page, seed }) => {
  const { strong } = await setUp(seed)
  const lifting = await sessionToday(seed, strong)
  await openApp(page)

  await page.getByRole('checkbox', { name: lifting.title }).first().click()
  await expect.poll(async () => (await seed.week(WEEK)).tasks.find((task) => task.id === lifting.id)?.state).toBe('done')
  await goTo(page, 'Week')

  const goal = page.getByRole('region', { name: 'Progress' }).locator('.week-goal', { hasText: 'Be strong' })
  await expect(goal.locator('.week-goal-count')).toHaveText('1 of 3')
  await expect(goal.locator('.week-goal-pacing')).toHaveText(/days? left · |Done for the week/)
  await expect(page.getByRole('region', { name: 'Progress' })).not.toContainText(/behind|warning|missed|late/i)
})

// TODAY-07 A value on a done task
test('a done amount session takes a value, changed, cleared, and cleared by unchecking', async ({ page, seed }) => {
  const { run } = await setUp(seed)
  const running = await sessionToday(seed, run)
  const logged = async () => (await seed.week(WEEK)).tasks.find((task) => task.id === running.id)?.valueLogged
  await openApp(page)
  await expect(page.getByRole('button', { name: /^Add miles to / })).toHaveCount(0)

  await page.getByRole('checkbox', { name: running.title }).click()
  await page.getByRole('button', { name: `Add miles to ${running.title}` }).click()
  const valueSheet = page.getByRole('dialog', { name: running.title })
  await expect(valueSheet.getByRole('button')).toHaveText(['Cancel', 'Save'])
  await valueSheet.getByLabel('Miles').fill('5')
  await valueSheet.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, running.title).locator('.task-value')).toHaveText('5 miles')
  await expect.poll(logged).toBe(5)

  await goTo(page, 'Week')
  await expect(page.locator('.week-goal', { hasText: 'Run' }).locator('.week-goal-count')).toHaveText('5 of 25 miles')
  await goTo(page, 'Today')

  await page.getByRole('button', { name: `Change 5 miles for ${running.title}` }).click()
  await valueSheet.getByLabel('Miles').fill('5.5')
  await valueSheet.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, running.title).locator('.task-value')).toHaveText('5.5 miles')
  await expect.poll(logged).toBe(5.5)

  await page.getByRole('button', { name: `Change 5.5 miles for ${running.title}` }).click()
  await valueSheet.getByLabel('Miles').fill('')
  await valueSheet.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, running.title).locator('.task-value')).toHaveText('Add miles')
  await expect.poll(logged).toBeNull()

  await page.getByRole('button', { name: `Add miles to ${running.title}` }).click()
  await valueSheet.getByLabel('Miles').fill('3')
  await valueSheet.getByRole('button', { name: 'Save' }).click()
  await expect.poll(logged).toBe(3)
  await page.getByRole('checkbox', { name: running.title }).click()
  await expect(row(page, running.title).locator('.task-value')).toHaveCount(0)
  await expect.poll(logged).toBeNull()
})

// TODAY-08 By goal
test('By goal shows Keep life running first, then a card per goal, done tasks last in each', async ({ page, seed }) => {
  const { strong, run } = await setUp(seed)
  const lifting = await sessionToday(seed, strong)
  await sessionToday(seed, run)
  await openApp(page)

  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'By goal' }).click()

  const cards = page.locator('.today-group')
  await expect(cards.first()).toHaveAccessibleName('Keep life running')
  await expect(cards.first().getByRole('checkbox')).toHaveCount(2)
  await expect(cards.nth(1)).toHaveAccessibleName('Be strong · Be fit')
  await expect(cards.nth(1).getByRole('progressbar')).toBeVisible()
  await expect(cards.nth(1)).not.toContainText(/of \d+ done/)
  await expect(cards.nth(2)).toHaveAccessibleName('Run · Be fit')

  const strongCard = cards.nth(1)
  await strongCard.getByRole('checkbox', { name: lifting.title }).click()
  await expect(strongCard.getByRole('checkbox').last()).toHaveAccessibleName(lifting.title)
  await expect(strongCard.getByRole('checkbox').last()).toBeChecked()
})

// TODAY-09 The view is remembered
test('By goal is still on after a reload, and List comes back', async ({ page, seed }) => {
  await setUp(seed)
  await openApp(page)
  const view = page.getByRole('group', { name: 'View' })

  await view.getByRole('button', { name: 'By goal' }).click()
  await reloadApp(page)

  await expect(view.getByRole('button', { name: 'By goal' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.today-group').first()).toHaveAccessibleName('Keep life running')
  await view.getByRole('button', { name: 'List' }).click()
  await expect(view.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
})

// TODAY-13 The task sheet
test("each task's sheet offers what fits it: a session, one added by hand, and a done task", async ({ page, seed }) => {
  const { strong } = await setUp(seed)
  const lifting = await sessionToday(seed, strong)
  await openApp(page)
  await expect(page.getByRole('button', { name: /⋯|More/ })).toHaveCount(0)

  await page.getByRole('button', { name: lifting.title, exact: true }).first().click()
  await expect(sheet(page)).toContainText('Goal session')
  await expect(sheet(page).getByRole('radio', { name: 'In the bank' })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Swap' })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Not this time' })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: /^Delete/ })).toHaveCount(0)
  await expect(sheet(page).getByRole('button', { name: 'Save' })).toBeDisabled()
  await sheet(page).getByRole('button', { name: /From Be strong's weekly target/ }).click()
  await expect(heading(page)).toHaveText(/Be strong/)
  await expect(page.getByRole('button', { name: /Today/ }).first()).toHaveText('‹ Today')
  await page.getByRole('button', { name: /Today/ }).first().click()

  await openSheet(page, 'Call the bank')
  await expect(sheet(page)).toContainText('Added by you')
  await expect(sheet(page).locator('.task-sheet-actions').getByRole('button')).toHaveText(['Swap', 'Not doing it', 'Delete (made by mistake)'])
  await expect(sheet(page).getByRole('button', { name: 'Save' })).toBeDisabled()
  await page.keyboard.press('Escape')

  await page.getByRole('checkbox', { name: 'Fill out my ballot' }).click()
  await openSheet(page, 'Fill out my ballot')
  await expect(sheet(page).getByRole('checkbox')).toBeChecked()
  await expect(sheet(page).getByRole('button', { name: /Swap|Not doing it|Delete|Save/ })).toHaveCount(0)
})

// TODAY-13c Not this time and Not doing it
test('Not this time and Not doing it ask once, take the task off today, and need a connection', async ({ page, seed, context }) => {
  const { strong } = await setUp(seed)
  const lifting = await sessionToday(seed, strong)
  await openApp(page)

  await page.getByRole('button', { name: lifting.title, exact: true }).first().click()
  await sheet(page).getByRole('button', { name: 'Not this time' }).click()
  const ask = page.getByRole('dialog', { name: `Not this time for “${lifting.title}”?` })
  await expect(ask).toContainText('It stays in your history, and nothing counts against you.')
  await expect(ask.getByRole('button')).toHaveText(['Cancel', 'Not this time'])
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('checkbox', { name: lifting.title })).toHaveCount(1)
  await page.getByRole('button', { name: lifting.title, exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Not this time' }).click()
  await ask.getByRole('button', { name: 'Not this time' }).click()
  await expect(page.getByRole('checkbox', { name: lifting.title })).toHaveCount(0)
  // A dropped task leaves the week's list.
  expect((await seed.week(WEEK)).tasks.find((task) => task.id === lifting.id)?.state ?? 'not listed').toMatch(/dropped|not listed/)

  await context.setOffline(true)
  await openSheet(page, 'Call the bank')
  await sheet(page).getByRole('button', { name: 'Not doing it' }).click()
  const notDoing = page.getByRole('dialog', { name: 'Not doing “Call the bank”?' })
  await expect(notDoing.getByRole('button')).toHaveText(['Cancel', 'Not doing it'])
  await notDoing.getByRole('button', { name: 'Not doing it' }).click()
  await expect(page.getByText("Couldn't remove that. Try again.")).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Call the bank' })).toBeVisible()
  await context.setOffline(false)
})

// TODAY-14 Add from Today
test('+ on Today starts On today, with a time and no due date, and says where it went', async ({ page, seed }) => {
  await setUp(seed)
  await openApp(page)

  const add = await openAdd(page)
  await expect(add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Task' })).toHaveAttribute('aria-pressed', 'true')
  await expect(add.getByRole('radio', { name: 'On today' })).toBeChecked()
  await expect(add.getByLabel('Time (optional)')).toBeVisible()
  await expect(add.getByRole('combobox', { name: 'By or at' })).toBeVisible()
  await expect(add.getByText("It goes on today's list.")).toBeVisible()
  await expect(add.getByLabel('Due by (optional)')).toHaveCount(0)

  await add.getByText('In the bank', { exact: true }).click()
  await expect(add.getByLabel('Due by (optional)')).toBeVisible()
  await expect(add.getByLabel('Time (optional)')).toHaveCount(0)
  await add.getByText('On a day', { exact: true }).click()
  await expect(add.getByLabel('Day', { exact: true })).toBeVisible()
  await expect(add.getByLabel('Time (optional)')).toBeVisible()

  await add.getByText('On today', { exact: true }).click()
  await add.getByLabel('What', { exact: true }).fill('Water the plants')
  await add.getByRole('button', { name: 'Save' }).click()
  const added = page.getByText('Added to today.')
  await expect(added).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Water the plants' })).toBeVisible()
  await expect(added).toBeHidden({ timeout: 8000 })
})

// TODAY-14b Add opens on what the page implies
test('+ opens on what each page implies, never on the tab used last', async ({ page, seed }) => {
  await setUp(seed)
  const paused = await seed.goal({ label: 'Read', measurableLine: '2 evenings a week', type: 'building', weeklyTarget: { kind: 'count', sessions: 2, unit: 'evenings' } })
  await seed.pause(paused)
  await openApp(page)
  const goalChip = (add: Locator) => add.getByRole('group', { name: 'For a goal (optional)' }).getByRole('radio', { checked: true })
  const opensOn = async (tab: 'Task' | 'Goal', when?: string) => {
    const add = await openAdd(page)
    await expect(add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: tab })).toHaveAttribute('aria-pressed', 'true')
    if (when) await expect(add.getByRole('radio', { name: when })).toBeChecked()
    return add
  }
  const close = async () => {
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  }

  await opensOn('Task', 'On today')
  await close()

  await goTo(page, 'Week')
  await page.getByRole('region', { name: 'Days' }).getByRole('button', { name: /^Mon / }).click()
  await opensOn('Task', 'On today')
  await close()
  await page.getByRole('button', { name: /This week/ }).click()
  await page.getByRole('region', { name: 'Days' }).getByRole('button', { name: /^Fri / }).click()
  const future = await opensOn('Task', 'On a day')
  await expect(future.getByLabel('Day', { exact: true })).toHaveValue('2026-12-18')
  await close()
  await page.getByRole('button', { name: /This week/ }).click()
  await opensOn('Task', 'In the bank')
  await close()

  await goTo(page, 'Aspirations')
  await opensOn('Task', 'In the bank')
  await close()
  await page.getByRole('button', { name: 'Be fit', exact: true }).click()
  await expect(heading(page)).toHaveText('Be fit')
  const goal = await opensOn('Goal')
  await goal.getByRole('button', { name: 'Building' }).click()
  await expect(goal.getByRole('group', { name: 'What’s this for?' }).getByRole('radio', { checked: true })).toHaveAccessibleName('Be fit')
  await close()
  await page.getByRole('button', { name: /Be strong/ }).first().click()
  await expect(heading(page)).toHaveText(/Be strong/)
  const forGoal = await opensOn('Task', 'In the bank')
  await expect(goalChip(forGoal)).toHaveAccessibleName('Be strong')
  await close()

  await goTo(page, 'Aspirations')
  await page.getByRole('button', { name: /Keep life running/ }).click()
  await opensOn('Task', 'In the bank')
  await close()

  await goTo(page, 'Aspirations')
  await page.getByRole('button', { name: /Read/ }).first().click()
  await expect(heading(page)).toHaveText(/Read/)
  const forPaused = await opensOn('Task', 'In the bank')
  await expect(goalChip(forPaused)).toHaveAccessibleName('None')
  await close()
})

test('goals that share a label show their measurable line on their chips', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  for (const measurableLine of ['bench 175', 'squat 225'])
    await seed.goal({ label: 'Be strong', measurableLine, type: 'building', aspirationId: fit, weeklyTarget: { kind: 'count', sessions: 2, unit: 'lifting sessions' } })
  await openApp(page)

  const add = await openAdd(page)
  const chips = add.getByRole('group', { name: 'For a goal (optional)' }).locator('label', { hasText: 'Be strong' })
  await expect(chips).toHaveCount(2)
  await expect(chips.locator('.choice-chips-detail')).toHaveText(['bench 175', 'squat 225'])
})

// TODAY-16 The Coming up line
test("Today's Coming up line names the next thing set to a day, and opens Coming up", async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' }) // with none, + opens on Aspiration
  await openApp(page)
  await expect(page.getByRole('button', { name: /^Coming up: / })).toHaveCount(0)

  await seed.task({ title: 'Dentist cleaning', day: '2026-12-28' })
  await reloadApp(page)
  const line = page.getByRole('button', { name: /^Coming up: / })
  await expect(line).toHaveText('Coming up: Dentist cleaning · Mon, Dec 28 ›') // more than six days away: dated

  const add = await openAdd(page)
  await add.getByLabel('What', { exact: true }).fill('Haircut')
  await add.getByText('On a day', { exact: true }).click()
  await add.getByLabel('Day', { exact: true }).fill('2026-12-19')
  await add.getByLabel('Time (optional)').fill('16:30')
  await add.getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await seed.week(WEEK)).tasks.some((task) => task.title === 'Haircut')).toBe(true)
  await reloadApp(page)

  await expect(line).toHaveText('Coming up: Haircut · Sat at 4:30 p.m. ›')
  await line.click()
  await expect(heading(page)).toHaveText('Coming up')
})

// TODAY-04 The header stays pinned
test('scrolled down, the heading, count and bar stay; the List / By goal toggle scrolls away', async ({ page, seed }) => {
  for (let n = 1; n <= 14; n += 1) await seed.task({ title: `Errand ${n}`, day: TODAY })
  await openApp(page)
  await expect(taskRows(page)).toHaveCount(14)
  const toggle = page.getByRole('group', { name: 'View' })
  await expect(toggle).toBeInViewport()

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))

  await expect(page.getByRole('checkbox', { name: 'Errand 14' })).toBeInViewport()
  await expect(heading(page)).toBeInViewport()
  await expect(page.getByText('0 of 14 done')).toBeInViewport()
  await expect(page.getByRole('progressbar').first()).toBeInViewport()
  await expect(toggle).not.toBeInViewport()
})

const SHAMING = /\b(overdue|missed|behind|late|failed|failure)\b/i
const PROMPTING = /\breview\b|\bplan (your|this|next) (week|day)\b/i

// TODAY-17 Tone
test('falling short reads as not yet: no overdue, missed, behind or late, and no prompt to review or plan', async ({
  page,
  seed,
  at,
}) => {
  await seed.beStrong(3)
  await seed.task({ title: 'Fix the gate', day: '2026-12-17' })
  await seed.task({ title: 'Call the bank', day: TODAY })
  // What's on screen; sheets not open are left out (the Re-plan sheet's is below).
  const shown = () => page.getByRole('main').innerText()

  // Saturday: Wednesday to Friday's sessions and tasks went undone.
  await at('2026-12-19T09:00')
  await openApp(page)
  await expect(heading(page)).toHaveText(/^Today/)
  expect(await shown()).not.toMatch(SHAMING)
  expect(await shown()).not.toMatch(PROMPTING)
  await goTo(page, 'Week')
  await expect(heading(page)).toHaveText('This week')
  await expect(page.getByRole('region', { name: 'Progress' })).toBeVisible()
  expect(await shown()).not.toMatch(SHAMING)
  await page.getByRole('region', { name: 'Days' }).getByRole('button', { name: /^Thu / }).click()
  await expect(heading(page)).toHaveText(/Thursday/)
  expect(await shown()).not.toMatch(SHAMING)

  // The Monday after: what rolled over and what lapsed. The app opens where it was left.
  await at('2026-12-21T09:00')
  await openApp(page)
  await goTo(page, 'Today')
  await expect(heading(page)).toHaveText(/^Today/)
  expect(await shown()).not.toMatch(SHAMING)
  expect(await shown()).not.toMatch(PROMPTING)
  await goTo(page, 'Week')
  await expect(heading(page)).toHaveText('This week')
  expect(await shown()).not.toMatch(SHAMING)
  await page.getByRole('button', { name: 'Previous week', exact: true }).click()
  await expect(heading(page)).toHaveText('Last week')
  await expect(page.getByRole('region', { name: 'Days' })).toBeVisible()
  expect(await shown()).not.toMatch(SHAMING)
})

// Expected to fail until the Re-plan sheet's "Nothing missed is added back." is reworded (#172).
test("the Re-plan sheet's words don't say missed", async ({ page, seed }) => {
  test.fail()
  await seed.beStrong(3)
  await openApp(page)
  await goTo(page, 'Week')
  await page.getByRole('button', { name: 'Re-plan the rest of this week' }).click()
  await expect(sheet(page)).toBeVisible()
  expect(await sheet(page).innerText()).not.toMatch(SHAMING)
})

// PHONE-05 Comes back where it was: closed from the switcher and opened again, as a new page in
// the same browser.
test('reopened, the app comes back on the day, the goal page and the view it was left on', async ({ page, context, seed }) => {
  await seed.beStrong(3)
  await seed.task({ title: 'Call the bank', day: TODAY })
  await openApp(page)
  let shown = page

  async function reopen() {
    const next = await context.newPage()
    await shown.close()
    shown = next
    await openApp(shown)
  }

  await shown.getByRole('group', { name: 'View' }).getByRole('button', { name: 'By goal' }).click()
  await reopen()
  await expect(heading(shown)).toHaveText(/^Today/)
  await expect(shown.getByRole('group', { name: 'View' }).getByRole('button', { name: 'By goal' })).toHaveAttribute('aria-pressed', 'true')

  await goTo(shown, 'Week')
  await shown.getByRole('region', { name: 'Days' }).getByRole('button', { name: /^Fri / }).click()
  await expect(heading(shown)).toHaveText(/^Friday/)
  await reopen()
  await expect(heading(shown)).toHaveText(/^Friday/)

  await openGoal(shown, 'Be strong')
  await reopen()
  await expect(heading(shown)).toHaveText('Be strong')
})
