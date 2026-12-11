import type { Locator, Page } from '@playwright/test'
import type { components } from '../src/api/openapi'
import { expect, openApp, test } from './fixtures'
import { goTo, openAdd, openWeek, stepWeek } from './screens'
import type { Seed } from './seed'

// Recurring items and Keep life running (REC-01 to 15, in ../docs/checks/04-recurring.md). Every
// test starts on Wednesday 16 Dec 2026 at 9 a.m.: today's weekday T is Wednesday, and the later
// weekday L is Friday.
const TODAY = '2026-12-16'
const FRIDAY = '2026-12-18'
const SATURDAY = '2026-12-19'
const WEEK = '2026-12-14'

type Schedule = components['schemas']['NewRecurringItem']['schedule']

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const sheet = (page: Page) => page.getByRole('dialog')
const weekly = (...weekdays: ('wednesday' | 'friday' | 'saturday')[]): Schedule => ({ kind: 'weekly', weekdays })
const flexible = (times: number): Schedule => ({ kind: 'flexible', times, period: 'week' })
const dayButton = (page: Page, day: string) => page.getByRole('region', { name: 'Days' }).getByRole('button', { name: new RegExp(`^${day} `) })

const item = (seed: Seed, name: string, schedule: Schedule, aspirationId?: string) =>
  seed.item({ name, schedule, startsOn: TODAY, ...(aspirationId && { aspirationId }) })

/** This week's tasks of an item, as the server has them. */
async function tasksOf(seed: Seed, title: string) {
  return (await seed.week(WEEK)).tasks.filter((task) => task.title === title)
}
const openDays = async (seed: Seed, title: string) =>
  (await tasksOf(seed, title)).filter((task) => task.state === 'open').map((task) => task.plannedDay)

async function openUpkeep(page: Page) {
  await goTo(page, 'Aspirations')
  await page.getByRole('button', { name: /^Keep life running/ }).click()
  await expect(heading(page)).toHaveText('Keep life running')
}
const upkeepRow = (page: Page, name: string) => page.locator('.upkeep-row', { has: page.locator('.upkeep-title', { hasText: name }) })

async function openAspiration(page: Page, name: string) {
  await goTo(page, 'Aspirations')
  await page.getByRole('button', { name, exact: true }).click()
  await expect(heading(page)).toHaveText(name)
}
const aspirationRow = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Recurring' }).getByRole('button').filter({ hasText: name })

/** The Add sheet's Recurring tab. */
async function openRecurringForm(page: Page) {
  const add = await openAdd(page)
  await add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Recurring' }).click()
  return add
}

/** The edit sheet of a recurring item listed on Keep life running. */
async function editFromUpkeep(page: Page, name: string) {
  await upkeepRow(page, name).click()
  const edit = page.getByRole('dialog', { name: 'Edit recurring item' })
  await expect(edit).toBeVisible()
  return edit
}

const weekdays = (form: Locator) => form.getByRole('group', { name: 'On' })

// REC-01 The Recurring form
test('the Recurring form offers a fixed day, weekly or monthly, or a flexible rhythm', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openRecurringForm(page)

  await expect(add.getByRole('textbox', { name: 'Name' })).toBeVisible()
  const repeats = add.getByRole('group', { name: 'Repeats', exact: true })
  await expect(repeats.getByRole('button', { name: 'Fixed day' })).toHaveAttribute('aria-pressed', 'true')
  await expect(add.getByRole('group', { name: 'Repeats every' }).getByRole('button', { name: 'Every week' })).toHaveAttribute('aria-pressed', 'true')
  await expect(weekdays(add).getByRole('button')).toHaveText(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
  const monday = weekdays(add).getByRole('button', { name: 'Mon' })
  await expect(monday).toHaveAttribute('aria-pressed', 'true')
  // Monday alone stays on.
  await monday.click()
  await expect(monday).toHaveAttribute('aria-pressed', 'true')

  await add.getByRole('button', { name: 'Every month' }).click()
  const day = add.getByRole('combobox', { name: 'Day' })
  const days = await day.locator('option').allTextContents()
  expect(days).toHaveLength(31)
  expect(days[0]).toBe('1st')
  expect(days[29]).toBe('30th')
  expect(days[30]).toBe('Last day')
  await day.selectOption('29')
  await expect(add).toContainText('In shorter months, the last day.')
  await day.selectOption('28')
  await expect(add).not.toContainText('In shorter months')

  await repeats.getByRole('button', { name: 'Flexible' }).click()
  await expect(add.getByRole('combobox', { name: 'How often' }).locator('option')).toHaveText([
    'Once a week',
    '2 times a week',
    '3 times a week',
    '4 times a week',
    '5 times a week',
    '6 times a week',
    'Every two weeks',
    'Once a month',
  ])
  const aspirations = add.getByRole('combobox', { name: 'Under an aspiration (optional)' })
  await expect(aspirations.locator('option')).toHaveText(['None (Keep life running)', 'Be fit'])
  // No time of day.
  await expect(add.getByLabel(/time/i)).toHaveCount(0)
})

// REC-02 Fixed day due today, REC-03 Later this week, REC-04 Flexible, REC-05 Under an aspiration, REC-06 Reads back
test('items added from the form are placed on their days, and read back their repeat', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)

  async function addItem(name: string, set: (add: Locator) => Promise<void>) {
    const add = await openRecurringForm(page)
    await add.getByRole('textbox', { name: 'Name' }).fill(name)
    await set(add)
    await add.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText("Added. It will show up in the plan when it's next due.")).toBeVisible()
    await expect(add).toBeHidden()
  }
  const onlyOn = (weekday: 'Wed' | 'Fri') => async (add: Locator) => {
    await weekdays(add).getByRole('button', { name: weekday }).click()
    await weekdays(add).getByRole('button', { name: 'Mon' }).click()
  }

  await addItem('Water the plants', onlyOn('Wed'))
  await addItem('Take out the trash', onlyOn('Fri'))
  await addItem('Laundry', async (add) => {
    await add.getByRole('button', { name: 'Flexible' }).click()
  })
  await addItem('Stretch', async (add) => {
    await add.getByRole('button', { name: 'Flexible' }).click()
    await add.getByRole('combobox', { name: 'How often' }).selectOption({ label: '3 times a week' })
    await add.getByRole('combobox', { name: 'Under an aspiration (optional)' }).selectOption({ label: 'Be fit' })
  })
  await addItem('Change the filter', async (add) => {
    await add.getByRole('button', { name: 'Every month' }).click()
    await add.getByRole('combobox', { name: 'Day' }).selectOption({ label: '1st' })
  })

  // REC-02: on today, with nothing under its title.
  expect(await openDays(seed, 'Water the plants')).toEqual([TODAY])
  await goTo(page, 'Today')
  const plants = page.getByRole('button', { name: 'Water the plants', exact: true })
  await expect(plants).toBeVisible()
  await expect(plants.locator('.task-subline')).toHaveCount(0)

  // REC-03: on Friday, not in the bank. REC-04: once, from today on.
  expect(await openDays(seed, 'Take out the trash')).toEqual([FRIDAY])
  const laundry = await openDays(seed, 'Laundry')
  expect(laundry).toHaveLength(1)
  expect(laundry[0]! >= TODAY).toBe(true)

  // REC-05: three days from today on, one a day; "Be fit" under its title where it shows.
  const stretch = await openDays(seed, 'Stretch')
  expect(stretch).toHaveLength(3)
  expect(new Set(stretch).size).toBe(3)
  for (const day of stretch) expect(day! >= TODAY).toBe(true)
  await openWeek(page)
  await dayButton(page, new Date(`${stretch[0]}T12:00`).toLocaleDateString('en-US', { weekday: 'short' })).click()
  await expect(page.getByRole('button', { name: 'Stretch', exact: true })).toContainText('Be fit')

  // REC-06: each reads its repeat; Stretch is on "Be fit", not here.
  await openUpkeep(page)
  await expect(upkeepRow(page, 'Water the plants')).toContainText('Every Wednesday')
  await expect(upkeepRow(page, 'Take out the trash')).toContainText('Every Friday')
  await expect(upkeepRow(page, 'Laundry')).toContainText('Once a week')
  await expect(upkeepRow(page, 'Change the filter')).toContainText('Monthly on the 1st')
  await expect(upkeepRow(page, 'Stretch')).toHaveCount(0)
  await openAspiration(page, 'Be fit')
  await expect(aspirationRow(page, 'Stretch')).toContainText('3 times a week')
})

// REC-06a Several weekdays, and the last day of the month
test('an item on two weekdays has a task on each, and one on the last day lands on Dec 31', async ({ page, seed }) => {
  await item(seed, 'Recycling', weekly('wednesday', 'friday'))
  await item(seed, 'Compost', weekly('wednesday', 'friday'))
  await item(seed, 'Pay the card', { kind: 'monthly', dayOfMonth: 31 })
  await openApp(page)

  expect(await openDays(seed, 'Recycling')).toEqual([TODAY, FRIDAY])
  // Each checks off on its own.
  await page.getByRole('checkbox', { name: 'Recycling' }).click()
  await expect(page.getByRole('checkbox', { name: 'Recycling' })).toBeChecked()
  await expect.poll(() => openDays(seed, 'Recycling')).toEqual([FRIDAY])

  await openUpkeep(page)
  await expect(upkeepRow(page, 'Recycling')).toContainText('Every Wednesday and Friday')
  await expect(upkeepRow(page, 'Pay the card')).toContainText('Monthly on the last day')

  // Friday alone: today's open task goes, the done one stays done, and Friday's stay.
  for (const name of ['Recycling', 'Compost']) {
    const edit = await editFromUpkeep(page, name)
    await weekdays(edit).getByRole('button', { name: 'Wed' }).click()
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(edit).toBeHidden()
    await expect(upkeepRow(page, name)).toContainText('Every Friday')
  }
  expect(await openDays(seed, 'Compost')).toEqual([FRIDAY])
  const recycling = await tasksOf(seed, 'Recycling')
  expect(recycling.map((task) => [task.plannedDay, task.state])).toEqual([
    [TODAY, 'done'],
    [FRIDAY, 'open'],
  ])

  // The week holding Dec 31 lists "Pay the card" on that day.
  await openWeek(page)
  await stepWeek(page, 'Next week')
  await stepWeek(page, 'Next week')
  await expect(dayButton(page, 'Thu')).toContainText('Pay the card')
})

// REC-07 Keep life running
test('Keep life running lists the items and loose tasks, and each task opens its sheet', async ({ page, seed }) => {
  await item(seed, 'Water the plants', weekly('wednesday'))
  await seed.task({ title: 'Fill out my ballot' })
  await seed.task({ title: 'Return library book' })
  await seed.task({ title: 'Renew the passport' })
  await openApp(page)
  await openUpkeep(page)

  await expect(upkeepRow(page, 'Water the plants')).toContainText('Every Wednesday')
  await expect(upkeepRow(page, 'Fill out my ballot')).toContainText('In the bank')

  // + Add recurring: the Add sheet on Recurring, under no aspiration; saved, it's listed here.
  await page.getByRole('button', { name: '+ Add recurring' }).click()
  const add = page.getByRole('dialog')
  await expect(add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Recurring' })).toHaveAttribute('aria-pressed', 'true')
  await expect(add.getByRole('combobox', { name: 'Under an aspiration (optional)' })).toHaveValue('')
  await add.getByRole('textbox', { name: 'Name' }).fill('Laundry')
  await add.getByRole('button', { name: 'Flexible' }).click()
  await add.getByRole('button', { name: 'Save' }).click()
  await expect(add).toBeHidden()
  await expect(upkeepRow(page, 'Laundry')).toContainText('Once a week')

  // A task opens the task sheet; put on Friday, its row says so, and the message opens Friday.
  // The Add sheet's line goes first: the next one would show under it.
  await expect(page.getByText("Added. It will show up in the plan when it's next due.")).toBeHidden({ timeout: 10_000 })
  await upkeepRow(page, 'Fill out my ballot').click()
  const ballot = sheet(page)
  await ballot.getByText('On a day', { exact: true }).click()
  await ballot.getByLabel('Day', { exact: true }).fill(FRIDAY)
  await ballot.getByRole('button', { name: 'Save' }).click()
  await expect(ballot).toBeHidden()
  await expect(upkeepRow(page, 'Fill out my ballot')).toContainText('Fri')
  await page.getByText('Moved to Fri, Dec 18.').click()
  await expect(heading(page)).toHaveText(/Friday/)
  await expect(page.getByRole('checkbox', { name: 'Fill out my ballot' })).toBeVisible()

  // Ticked in its sheet, a task leaves; Not doing it, confirmed, takes another away.
  await openUpkeep(page)
  await upkeepRow(page, 'Return library book').click()
  await sheet(page).getByRole('checkbox', { name: 'Return library book' }).click()
  await expect(upkeepRow(page, 'Return library book')).toHaveCount(0)
  await upkeepRow(page, 'Renew the passport').click()
  await sheet(page).getByRole('button', { name: 'Not doing it' }).click()
  await page.getByRole('dialog', { name: /^Not doing “Renew the passport”/ }).getByRole('button', { name: 'Not doing it' }).click()
  await expect(upkeepRow(page, 'Renew the passport')).toHaveCount(0)
})

// REC-08 Edit a name, REC-09 Edit a day, REC-10 Edit a count
test("an item's edits reach this week's open tasks, but not done or hand-moved ones", async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  await item(seed, 'Laundry', flexible(1))
  await item(seed, 'Take out the trash', weekly('friday'))
  await item(seed, 'Mop the floor', weekly('friday'))
  await item(seed, 'Stretch', flexible(3), fit)
  // Mop's task is moved to Thursday by hand.
  const [mop] = await tasksOf(seed, 'Mop the floor')
  await seed.place(mop.id, { week: WEEK, day: '2026-12-17' })
  await openApp(page)
  await openUpkeep(page)

  // REC-08: Save waits for a change; the open task is renamed too.
  const laundry = await editFromUpkeep(page, 'Laundry')
  await expect(laundry.getByRole('button', { name: 'Save' })).toBeDisabled()
  await laundry.getByRole('textbox', { name: 'Name' }).fill('Wash clothes')
  await laundry.getByRole('button', { name: 'Save' }).click()
  await expect(laundry).toBeHidden()
  await expect(upkeepRow(page, 'Wash clothes')).toBeVisible()
  expect(await openDays(seed, 'Wash clothes')).toHaveLength(1)
  expect(await tasksOf(seed, 'Laundry')).toHaveLength(0)

  // REC-09: to Saturday; the trash's task moves, the hand-moved one stays.
  for (const name of ['Take out the trash', 'Mop the floor']) {
    const edit = await editFromUpkeep(page, name)
    await weekdays(edit).getByRole('button', { name: 'Sat' }).click()
    await weekdays(edit).getByRole('button', { name: 'Fri' }).click()
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(edit).toBeHidden()
  }
  expect(await openDays(seed, 'Take out the trash')).toEqual([SATURDAY])
  expect(await openDays(seed, 'Mop the floor')).toEqual(['2026-12-17'])

  // REC-10: 3 to 2 drops the latest day's; 2 to 4 adds from today on, at most one a day.
  const before = (await openDays(seed, 'Stretch')).sort()
  await openAspiration(page, 'Be fit')
  const setTimes = async (label: string) => {
    await aspirationRow(page, 'Stretch').click()
    const edit = page.getByRole('dialog', { name: 'Edit recurring item' })
    await edit.getByRole('combobox', { name: 'How often' }).selectOption({ label })
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(edit).toBeHidden()
    await expect(aspirationRow(page, 'Stretch')).toContainText(label)
  }
  await setTimes('2 times a week')
  expect((await openDays(seed, 'Stretch')).sort()).toEqual(before.slice(0, 2))
  await setTimes('4 times a week')
  const after = await openDays(seed, 'Stretch')
  expect(after).toHaveLength(4)
  expect(new Set(after).size).toBe(4)
  for (const day of after) expect(day! >= TODAY).toBe(true)
})

// REC-11 Move an item to another aspiration, REC-12 Pause and resume
test('an item moved under an aspiration shows there and on Today; paused, its task leaves until resumed', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await item(seed, 'Water the plants', weekly('wednesday'))
  await item(seed, 'Laundry', flexible(1))
  await openApp(page)
  await openUpkeep(page)

  const plants = await editFromUpkeep(page, 'Water the plants')
  await plants.getByRole('combobox', { name: 'Under an aspiration (optional)' }).selectOption({ label: 'Be fit' })
  await plants.getByRole('button', { name: 'Save' }).click()
  await expect(plants).toBeHidden()
  await expect(upkeepRow(page, 'Water the plants')).toHaveCount(0)
  await openAspiration(page, 'Be fit')
  await expect(aspirationRow(page, 'Water the plants')).toContainText('Every Wednesday')
  await goTo(page, 'Today')
  await expect(page.getByRole('button', { name: 'Water the plants', exact: true })).toContainText('Be fit')

  // REC-12: Pause acts at once; the row stays, reading Paused, and the open task leaves.
  await openUpkeep(page)
  const laundry = await editFromUpkeep(page, 'Laundry')
  await laundry.getByRole('button', { name: 'Pause' }).click()
  await expect(laundry).toBeHidden()
  await expect(upkeepRow(page, 'Laundry')).toContainText('Paused')
  expect(await openDays(seed, 'Laundry')).toEqual([])

  const again = await editFromUpkeep(page, 'Laundry')
  await again.getByRole('button', { name: 'Resume' }).click()
  await expect(again).toBeHidden()
  await expect(upkeepRow(page, 'Laundry')).toContainText('Once a week')
  const resumed = await openDays(seed, 'Laundry')
  expect(resumed).toHaveLength(1)
  expect(resumed[0]! >= TODAY).toBe(true)
})

// REC-13 A failed save keeps what was typed
test('a save that fails offline keeps the sheet and what was typed', async ({ page, seed }) => {
  await item(seed, 'Laundry', flexible(1))
  await openApp(page)
  await openUpkeep(page)
  const edit = await editFromUpkeep(page, 'Laundry')

  await page.context().setOffline(true)
  await edit.getByRole('textbox', { name: 'Name' }).fill('Wash clothes')
  await edit.getByRole('button', { name: 'Save' }).click()

  await expect(edit.getByRole('status')).toHaveText("Couldn't save that. Try again.")
  await expect(edit).toBeVisible()
  await expect(edit.getByRole('textbox', { name: 'Name' })).toHaveValue('Wash clothes')
  await page.context().setOffline(false)
})

// REC-14 Move a fixed-day task within its week
test("a fixed-day task moves within its week only, and its item keeps its day", async ({ page, seed }) => {
  await item(seed, 'Take out the trash', weekly('friday'))
  await openWeek(page)
  await dayButton(page, 'Fri').click()
  await page.getByRole('button', { name: 'Take out the trash', exact: true }).click()
  const trash = sheet(page)

  await expect(trash.locator('.task-sheet-heading')).toHaveText('Keep life running · fixed day')
  await expect(trash).toContainText('Moves this week only; it stays on Fridays.')
  await expect(trash.getByRole('radio', { name: 'In the bank' })).toHaveCount(0)
  await expect(trash.getByLabel('Day', { exact: true })).toHaveAttribute('min', TODAY)
  await expect(trash.getByLabel('Day', { exact: true })).toHaveAttribute('max', '2026-12-20')
  await expect(trash.getByRole('button', { name: 'Swap' })).toHaveCount(0)
  await expect(trash.getByRole('button', { name: 'Not this time' })).toBeVisible()
  await expect(trash.getByRole('button', { name: /Delete/ })).toHaveCount(0)

  await trash.getByLabel('Day', { exact: true }).fill(SATURDAY)
  await trash.getByRole('button', { name: 'Save' }).click()
  await expect(trash).toBeHidden()
  // The move is queued; it reaches the server a moment later.
  await expect.poll(() => openDays(seed, 'Take out the trash')).toEqual([SATURDAY])

  await openWeek(page)
  await dayButton(page, 'Sat').click()
  await page.getByRole('button', { name: 'Take out the trash', exact: true }).click()
  await expect(sheet(page)).toContainText('Moves this week only; it stays on Fridays.')
  await page.keyboard.press('Escape')
  await openUpkeep(page)
  await expect(upkeepRow(page, 'Take out the trash')).toContainText('Every Friday')
})

// REC-15 A monthly item's task names its date
test("a monthly item's task names its date, never a weekday", async ({ page, seed }) => {
  await item(seed, 'Check the smoke alarm', { kind: 'monthly', dayOfMonth: 16 })
  await openApp(page)

  await page.getByRole('button', { name: 'Check the smoke alarm', exact: true }).click()
  await expect(sheet(page)).toContainText('Moves this week only; it stays on the 16th.')
})
