import type { Page } from '@playwright/test'
import { expect, openApp, reloadApp, test } from './fixtures'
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
