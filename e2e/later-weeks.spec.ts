import type { Page } from '@playwright/test'
import { expect, openApp, reloadApp, test } from './fixtures'
import { goTo, openAdd, openSettings, openWeek, stepWeek } from './screens'
import { read } from './request'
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

// LATER-25 Re-plan next week, and when it isn't offered. The service worker is off so the offline
// re-plan can be failed as a dropped connection fails it: WebKit's offline emulation now and then
// leaves a request hanging instead.
test.describe('with the service worker off', () => {
  test.use({ serviceWorkers: 'block' })

  test('next week re-plans whole, offline it needs a connection, and later weeks offer nothing', async ({
    page,
    context,
    seed,
  }) => {
    const goalId = await setUp(seed)
    await openWeek(page)
    await stepWeek(page, 'Next week')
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

    await stepWeek(page, 'Next week')
    await expect(page.getByText('Dec 28–Jan 3')).toBeVisible()
    await expect(replanLink(page)).toHaveCount(0) // a later week

    // The weeks' reads land first: one failing after the re-plan replaces its message (#172).
    const weekRead = (monday: string) =>
      page.waitForResponse((response) => response.url().endsWith(`/api/weeks/${monday}`) && response.request().method() === 'GET')
    const reads = Promise.all([weekRead(WEEK), weekRead(NEXT_WEEK)])
    await page.getByRole('button', { name: 'This week' }).click()
    await expect(heading(page)).toHaveText('This week')
    await reads
    await context.setOffline(true)
    await page.route('**/api/weeks/*/replan', (route) => route.abort('internetdisconnected'))
    await replanLink(page).click()
    await sheet(page).getByRole('button', { name: 'Re-plan' }).click()
    await expect(page.getByText('Re-planning needs a connection. Nothing changed.')).toBeVisible()
    await context.setOffline(false)
    expect(days(await seed.week(WEEK))).toEqual(thisWeek)
  })

})

// The checks' fuller setup: Be strong with a deadline 30 days ahead and a milestone 16 days ahead.
const DEADLINE = '2027-01-15'
const MILESTONE = '2027-01-01'

async function setUpDated(seed: Seed) {
  const goalId = await seed.beStrong(3, { deadline: DEADLINE })
  await seed.milestone({ goalId, measurableLine: 'bench 160', targetDate: MILESTONE })
  await seed.item({ name: 'Take out the trash', schedule: { kind: 'weekly', weekdays: ['tuesday'] }, startsOn: '2026-12-16' })
  return goalId
}

const stepForward = (page: Page) => stepWeek(page, 'Next week')
const stepBack = (page: Page) => stepWeek(page, 'Previous week')
const weekDay = (page: Page, day: string) =>
  page.getByRole('region', { name: 'Days' }).getByRole('button', { name: new RegExp(`^${day} `) })

async function addOnADay(page: Page, title: string, day: string, time?: string) {
  const add = await openAdd(page)
  await add.getByLabel('What', { exact: true }).fill(title)
  await add.getByText('On a day', { exact: true }).click()
  await add.getByLabel('Day', { exact: true }).fill(day)
  if (time) await add.getByLabel('Time (optional)').fill(time)
  await add.getByRole('button', { name: 'Save' }).click()
}

// LATER-01 On a day in the Add sheet
test('the Add sheet offers On a day, with a day from today and a time, and no due date', async ({ page, seed }) => {
  await setUpDated(seed)
  await openApp(page)

  const add = await openAdd(page)
  await expect(add.getByRole('group', { name: 'When' }).getByRole('radio')).toHaveCount(3)
  for (const when of ['On today', 'In the bank', 'On a day']) await expect(add.getByRole('radio', { name: when })).toBeVisible()
  await add.getByText('On a day', { exact: true }).click()

  await expect(add.getByLabel('Day', { exact: true })).toHaveAttribute('min', '2026-12-16')
  await expect(add.getByLabel('Time (optional)')).toBeVisible()
  await expect(add.getByLabel('Due by (optional)')).toHaveCount(0)
  await expect(add.getByRole('group', { name: 'For a goal (optional)' })).toBeVisible()
})

// LATER-02 Set a task on a later day
test('a task set on a later day says so, and the message opens that day', async ({ page, seed }) => {
  await setUpDated(seed)
  await openWeek(page)

  await addOnADay(page, 'Dentist cleaning', '2026-12-25', '15:00')

  await page.getByText('Set for Fri, Dec 25.').click()
  await expect(heading(page)).toHaveText(/^Friday/)
  await expect(page.getByText('Dentist cleaning')).toBeVisible()
  await page.getByRole('button', { name: /Next week/ }).first().click()
  await expect(heading(page)).toHaveText('Next week')
  await expect(weekDay(page, 'Fri')).toContainText('Dentist cleaning')
})

// LATER-03 On a day for today
test('On a day for today adds it to today, and from Week the message opens Today', async ({ page, seed }) => {
  await setUpDated(seed)
  await openWeek(page)

  await addOnADay(page, 'Post the letter', '2026-12-16')

  await page.getByText('Added to today.').click()
  await expect(heading(page)).toHaveText('Today · Wednesday')
  await expect(page.getByRole('checkbox', { name: 'Post the letter' })).toBeVisible()
})

// LATER-04 Step forward
test('stepping forward names next week, then the week of its date, and This week comes back', async ({ page, seed }) => {
  await setUpDated(seed)
  await openWeek(page)
  await expect(page.getByRole('button', { name: 'Plan next week ›' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Coming up ›' })).toBeVisible()

  await stepForward(page)
  await expect(heading(page)).toHaveText('Next week')
  await expect(page.getByText('Dec 21–27', { exact: true })).toBeVisible()
  await stepForward(page)
  await expect(heading(page)).toHaveText('Week of Dec 28')

  await page.getByRole('button', { name: 'This week' }).click()
  await expect(heading(page)).toHaveText('This week')
})

// LATER-05 How far
test('Week steps 12 weeks ahead at most, and not before this week for a fresh user', async ({ page, seed }) => {
  await setUpDated(seed)
  await openWeek(page)
  await expect(page.getByRole('button', { name: 'Previous week', exact: true })).toBeDisabled()

  for (let n = 0; n < 12; n += 1) await stepForward(page)

  await expect(heading(page)).toHaveText('Week of Mar 8, 2027')
  await expect(page.getByRole('button', { name: 'Next week', exact: true })).toBeDisabled()
  for (let n = 0; n < 12; n += 1) await stepBack(page)
  await expect(heading(page)).toHaveText('This week')
  await expect(page.getByRole('button', { name: 'Previous week', exact: true })).toBeDisabled()
})

// LATER-06 A week that hasn't opened (on the week after next: next week's own note is LATER-18's)
test("a week not yet open shows only what's known, with expected counts", async ({ page, seed }) => {
  await setUpDated(seed)
  await seed.task({ title: 'Dentist cleaning', day: '2026-12-30', timeOfDay: { kind: 'at', time: '15:00' } })
  await openWeek(page)

  await stepForward(page)
  await stepForward(page)

  await expect(heading(page)).toHaveText('Week of Dec 28')
  await expect(
    page.getByText("Only what's set to a day shows here so far. Recurring work is placed when that week is planned, or when it starts."),
  ).toBeVisible()
  await expect(page.getByText('Expected, from your goals and recurring items')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Progress' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: /^Bank/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Days' }).getByRole('img')).toHaveCount(0)
  await expect(weekDay(page, 'Tue')).toContainText('Take out the trash')
  await expect(weekDay(page, 'Wed')).toContainText('Dentist cleaning at 3 p.m.')
  await expect(weekDay(page, 'Fri')).toContainText('Check in: Be strong')
  await expect(weekDay(page, 'Mon')).toContainText('Nothing set yet')

  for (let n = 0; n < 2; n += 1) await stepForward(page)
  await expect(heading(page)).toHaveText('Week of Jan 11, 2027')
  await expect(weekDay(page, 'Fri')).toContainText('Deadline: Be strong')
})

// LATER-07 Counts and the week bar (the line not wrapping at 390 px is still for an agent)
test('every week has a counts line and a bar; a not-yet-open week counts what it expects', async ({ page, seed }) => {
  await setUpDated(seed)
  await seed.task({ title: 'Dentist cleaning', day: '2026-12-30', timeOfDay: { kind: 'at', time: '15:00' } })
  const counts = page.locator('.week-fullness')
  await openWeek(page)
  await expect(counts.getByRole('img')).toBeVisible()
  await expect(counts).toContainText(/for 1 goal/)

  await stepForward(page)
  await stepForward(page)
  await expect(counts).toContainText('3 for 1 goal')
  await expect(counts).toContainText('1 upkeep')
  await expect(counts).toContainText('1 added')
  await expect(counts.getByRole('img')).toBeVisible()
})

test('a recurring item under an aspiration counts with the goals, on this week and a later one', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  await seed.goal({
    label: 'Be strong',
    measurableLine: 'bench 175',
    type: 'building',
    aspirationId: fit,
    weeklyTarget: { kind: 'count', sessions: 3, unit: 'lifting sessions' },
  })
  await seed.item({ name: 'Take out the trash', schedule: { kind: 'weekly', weekdays: ['tuesday'] }, startsOn: '2026-12-16' })
  const counts = page.locator('.week-fullness')
  await openWeek(page)
  // The trash's Tuesday has passed this week, so this week has no upkeep.
  await expect(counts).toContainText('3 for 1 goal')
  await expect(counts).toContainText('0 upkeep')

  // Friday is still ahead this week.
  await seed.item({ name: 'Stretch', schedule: { kind: 'weekly', weekdays: ['friday'] }, startsOn: '2026-12-16', aspirationId: fit })
  await reloadApp(page)

  await expect(counts).toContainText('4 for 1 goal')
  await expect(counts).toContainText('0 upkeep')
  await stepForward(page)
  await stepForward(page)
  await expect(heading(page)).toHaveText('Week of Dec 28')
  await expect(counts).toContainText('4 for 1 goal')
  await expect(counts).toContainText('1 upkeep')
})

// LATER-08 A day of a week not yet open
test('a day of a week not yet open shows what is set, read-only, and goes back to its week', async ({ page, seed }) => {
  await setUpDated(seed)
  await seed.task({ title: 'Dentist cleaning', day: '2026-12-29', timeOfDay: { kind: 'at', time: '15:00' } })
  await openWeek(page)
  await stepForward(page)
  await stepForward(page)

  await weekDay(page, 'Tue').click()

  await expect(heading(page)).toHaveText(/^Tuesday/)
  await expect(page.getByText("Only what's set so far. Recurring work is placed when that week is planned, or when it starts.")).toBeVisible()
  const dentist = page.getByRole('checkbox', { name: 'Dentist cleaning' })
  await expect(dentist).toHaveClass(/is-later/)
  await expect(dentist).toBeDisabled()
  const also = page.getByRole('region', { name: 'Also that day' })
  await expect(also).toContainText('Take out the trash')
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Pull from bank' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Dentist cleaning', exact: true }).click()
  const taskSheet = sheet(page)
  await expect(taskSheet.getByRole('radio', { name: 'In the bank' })).toHaveCount(0)
  await expect(taskSheet.getByRole('button', { name: 'Swap' })).toHaveCount(0)
  await expect(taskSheet.locator('.task-sheet-actions').getByRole('button')).toHaveText(['Not doing it', 'Delete (made by mistake)'])
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: /Week of Dec 28/ }).click()
  await expect(heading(page)).toHaveText('Week of Dec 28')
})

// LATER-09 Move a set task
test('a set task moves to a day in another later week, and stays', async ({ page, seed }) => {
  await setUpDated(seed)
  const dentist = await seed.task({ title: 'Dentist cleaning', day: '2026-12-25', timeOfDay: { kind: 'at', time: '15:00' } })
  await openWeek(page)
  await stepForward(page)
  await weekDay(page, 'Fri').click()

  await page.getByRole('button', { name: 'Dentist cleaning', exact: true }).click()
  await expect(sheet(page).getByLabel('Day', { exact: true })).toHaveAttribute('min', '2026-12-16')
  await sheet(page).getByLabel('Day', { exact: true }).fill('2027-01-06')
  await sheet(page).getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('button', { name: 'Dentist cleaning', exact: true })).toHaveCount(0)
  await expect.poll(async () => (await seed.week('2027-01-04')).tasks.find((task) => task.id === dentist)?.plannedDay).toBe('2027-01-06')
  expect((await seed.week(NEXT_WEEK)).tasks.find((task) => task.id === dentist)).toBeUndefined()
})

// LATER-10 Not doing it
test('Not doing it asks once, then takes a set task off its week and Coming up', async ({ page, seed }) => {
  await setUpDated(seed)
  await seed.task({ title: 'Paint the fence', day: '2027-01-05' })
  await openWeek(page)
  for (let n = 0; n < 3; n += 1) await stepForward(page)
  await weekDay(page, 'Tue').click()

  await page.getByRole('button', { name: 'Paint the fence', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Not doing it' }).click()

  const ask = page.getByRole('dialog', { name: /Not doing “Paint the fence”\?/ })
  await expect(ask).toContainText('It stays in your history, and nothing counts against you.')
  await expect(ask.getByRole('button')).toHaveText(['Cancel', 'Not doing it'])
  await ask.getByRole('button', { name: 'Not doing it' }).click()

  await expect(page.getByRole('button', { name: 'Paint the fence', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: /Week of Jan 4/ }).click()
  // The header is drawn again once the week is read; a tap while it is can be lost.
  await expect(page.getByRole('region', { name: 'Days' })).toBeVisible()
  await page.getByRole('button', { name: 'Coming up ›' }).click()
  await expect(heading(page)).toHaveText('Coming up')
  // Its week is the third, closed at first: open it, and wait for what it lists.
  await page.getByRole('button', { name: /^Jan 4–10/ }).click()
  const itsWeek = page.locator('.coming-up-week', { hasText: 'Jan 4–10' })
  await expect(itsWeek).toContainText('Nothing set to a day')
  await expect(itsWeek).not.toContainText('Paint the fence')
})

// LATER-10a Swap from next week
test("a swap on next week can take a task you added to this week's bank", async ({ page, seed }) => {
  await setUpDated(seed)
  await seed.planNextWeek(NEXT_WEEK)
  await seed.task({ title: 'Fix the gate' })
  const next = await seed.week(NEXT_WEEK)
  const session = next.tasks.find((task) => task.goalId && task.plannedDay)
  expect(session).toBeTruthy()
  await openWeek(page)
  await stepForward(page)
  const weekday = new Date(`${session!.plannedDay}T12:00`).toLocaleDateString('en-US', { weekday: 'short' })
  await weekDay(page, weekday).click()

  await page.getByRole('button', { name: session!.title, exact: true }).first().click()
  await sheet(page).getByRole('button', { name: 'Swap' }).click()

  const picker = page.getByRole('dialog').last()
  await expect(picker).toContainText('Fix the gate')
  await picker.getByRole('button', { name: /Fix the gate/ }).click()

  await expect(page.getByRole('checkbox', { name: 'Fix the gate' })).toBeVisible()
  await expect.poll(async () => (await seed.week(NEXT_WEEK)).tasks.find((task) => task.title === 'Fix the gate')?.plannedDay).toBe(session!.plannedDay)
  expect((await seed.week(WEEK)).tasks.find((task) => task.title === 'Fix the gate' && task.plannedDay === null)).toBeUndefined()
})

// LATER-19 The planning time
test('the planning time saves on choosing, and is kept', async ({ page, seed }) => {
  await setUp(seed)
  await openApp(page)
  await openSettings(page)
  const when = page.getByRole('combobox', { name: "If I haven't planned next week, plan it" })

  await expect(when).toHaveValue('whenWeekStarts')
  await expect(when.getByRole('option')).toHaveText([
    'When the week starts (Monday)',
    'Sunday evening, 6 p.m.',
    'Saturday morning, 7 a.m.',
    'Friday evening, 6 p.m.',
  ])
  await expect(page.getByText('You can always plan it earlier yourself, from Week.')).toBeVisible()
  await when.selectOption('fridayEvening')
  await expect.poll(async () => (await read<{ planNextWeek: string }>(page.request, '/api/settings')).planNextWeek).toBe('fridayEvening')

  await goTo(page, 'Today')
  await openSettings(page)
  await expect(when).toHaveValue('fridayEvening')
})

// LATER-22 Dates in another year (a goal or step dated next year is still for an agent)
test('a date shows its year only when it is not this year', async ({ page, seed }) => {
  await setUp(seed)
  await openWeek(page)

  await stepForward(page)
  await stepForward(page)
  await expect(heading(page)).toHaveText('Week of Dec 28')
  await expect(page.getByText('Dec 28–Jan 3, 2027', { exact: true })).toBeVisible()
  await stepForward(page)
  await expect(heading(page)).toHaveText('Week of Jan 4, 2027')
  await expect(page.getByText('Jan 4–10, 2027', { exact: true })).toBeVisible()

  await weekDay(page, 'Mon').click()
  await expect(heading(page)).toHaveText('Monday · Jan 4, 2027')
})

// LATER-27 Nothing recurring on
test('with nothing recurring on, next week offers no planning until something is', async ({ page, seed }) => {
  const goalId = await seed.beStrong(3)
  await seed.pause(goalId)
  await openWeek(page)

  await expect(page.getByRole('button', { name: 'Plan next week ›' })).toHaveCount(0)
  await stepForward(page)
  await expect(heading(page)).toHaveText('Next week')
  await expect(page.getByRole('button', { name: 'Plan next week', exact: true })).toHaveCount(0)

  await seed.resume(goalId)
  await reloadApp(page)
  await expect(page.getByRole('button', { name: 'Plan next week', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'This week' }).click()
  await expect(page.getByRole('button', { name: 'Plan next week ›' })).toBeVisible()

  await seed.planNextWeek(NEXT_WEEK)
  await seed.pause(goalId)
  await reloadApp(page)
  await expect(page.getByRole('button', { name: 'Next week ›' })).toBeVisible()
})

// The wrap-up checks run on a Thursday, with next week planned: a wrap-up can't be undone.
test.describe('wrapped up on a Thursday', () => {
  test.use({ now: '2026-12-17T09:00' })
  const THURSDAY = '2026-12-17'

  async function wrapUp(page: Page) {
    await openWeek(page)
    await page.getByRole('button', { name: 'Wrap up this week' }).click()
    await sheet(page).locator('.wrap-up-confirm').click()
    await expect(sheet(page)).toBeHidden()
    await expect(heading(page)).toHaveText('This week')
  }

  // LATER-21 After a mid-week wrap-up (a goal's page, Keep life running and a target change are
  // still for an agent)
  test('the week that was next starts today, and last week is the one wrapped up', async ({ page, context, seed }) => {
    await setUp(seed)
    await seed.planNextWeek(NEXT_WEEK)
    await seed.task({ title: 'Fix the gate' })

    await wrapUp(page)

    await expect(page.getByText('Dec 17–27', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Days' }).locator('.week-day-name')).toHaveText([
      'Thu 17', 'Fri 18', 'Sat 19', 'Sun 20', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun',
    ])
    await expect(weekDay(page, 'Thu 17')).toHaveAttribute('aria-current', 'date')
    expect((await seed.week(NEXT_WEEK)).isCurrent).toBe(true)

    await stepBack(page)
    await expect(heading(page)).toHaveText('Last week')
    await expect(page.getByText('Dec 14–20', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Days' }).locator('[aria-current="date"]')).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Days' }).locator('[data-past="false"]')).toHaveCount(0)
    await expect(page.locator('.week-goal-pacing', { hasText: /days? left/ })).toHaveCount(0)

    await goTo(page, 'Today')
    await expect(heading(page)).toHaveText('Today · Thursday')
    await expect(page.getByRole('button', { name: 'Pull from bank' })).toBeVisible()
    const add = await openAdd(page)
    await add.getByLabel('What', { exact: true }).fill('Post the letter')
    await add.getByText('On today', { exact: true }).click()
    await add.getByRole('button', { name: 'Save' }).click()
    await expect.poll(async () => (await seed.week(NEXT_WEEK)).tasks.find((task) => task.title === 'Post the letter')?.plannedDay).toBe(THURSDAY)

    await context.setOffline(true)
    await page.reload()
    await expect(heading(page)).toHaveText('Today · Thursday')
    await expect(page.getByRole('checkbox', { name: 'Post the letter' })).toBeVisible()
    await context.setOffline(false)
  })

  // LATER-26 Re-plan after a mid-week wrap-up (Include today, a Sunday-night wrap-up and a goal
  // made afterwards are still for an agent)
  test("re-plan spreads the new week's sessions from tomorrow, across Monday, and undo puts them back", async ({ page, seed }) => {
    const goalId = await seed.beStrong(3)
    await seed.planNextWeek(NEXT_WEEK)
    await wrapUp(page)
    const sessionDays = async () =>
      (await seed.week(NEXT_WEEK)).tasks.filter((task) => task.goalId === goalId).map((task) => task.plannedDay).sort()
    const before = await sessionDays()
    expect(before.every((day) => day! >= NEXT_WEEK)).toBe(true) // waiting from Monday

    await page.getByRole('button', { name: 'Re-plan the rest of this week' }).click()
    await expect(sheet(page).getByRole('radio', { name: 'From tomorrow' })).toBeChecked()
    await expect(sheet(page).getByRole('radio', { name: 'Include today' })).toBeVisible()
    await sheet(page).getByRole('button', { name: 'Re-plan' }).click()

    await expect(page.getByText(/^Re-planned: \d+ tasks? moved\. Tap to undo\.$/)).toBeVisible()
    const after = await sessionDays()
    expect(after).toHaveLength(3)
    expect(new Set(after).size).toBe(3)
    expect(after.every((day) => day! > THURSDAY && day! <= '2026-12-27')).toBe(true)
    expect(after.some((day) => day! < NEXT_WEEK)).toBe(true)
    expect(after.some((day) => day! >= NEXT_WEEK)).toBe(true)

    await page.getByText(/^Re-planned: /).click()
    await expect(page.getByText('Back as it was.')).toBeVisible()
    await expect.poll(sessionDays).toEqual(before)
  })
})
