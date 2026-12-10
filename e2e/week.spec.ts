import type { Page } from '@playwright/test'
import { expect, openApp, reloadApp, test } from './fixtures'
import { goTo, openAdd, openSettings, openWeek } from './screens'
import { read } from './request'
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

// The checks' setup: "Be strong" with 3 sessions under "Be fit", and two tasks in the bank.
async function setUp(seed: Seed) {
  const goalId = await seed.beStrong(3)
  await seed.task({ title: 'Fix the gate' })
  await seed.task({ title: 'Buy stamps' })
  return goalId
}

const days = (page: Page) => page.getByRole('region', { name: 'Days' })

// WEEK-01 The week (the header staying pinned while scrolling is still for an agent)
test('Week shows this week, Monday to Sunday, today marked and past days dimmed', async ({ page, seed }) => {
  await setUp(seed)
  await openWeek(page)

  await expect(page.getByText('Dec 14–20', { exact: true })).toBeVisible()
  await expect(days(page).getByRole('button')).toHaveCount(7)
  await expect(days(page).locator('.week-day-name')).toHaveText(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
  await expect(days(page).locator('[aria-current="date"]')).toHaveCount(1)
  await expect(dayButton(page, 'Wed')).toHaveAttribute('aria-current', 'date')
  for (const day of ['Mon', 'Tue']) await expect(dayButton(page, day)).toHaveAttribute('data-past', 'true')
  await expect(dayButton(page, 'Thu')).toHaveAttribute('data-past', 'false')
  await expect(dayButton(page, 'Sun')).toContainText('Free day')
})

// WEEK-02 Progress
test("Progress shows the goal's count and a pacing line, and no warning", async ({ page, seed }) => {
  await setUp(seed)
  await openWeek(page)

  const progress = page.getByRole('region', { name: 'Progress' })
  await expect(progress.locator('.week-goal')).toHaveCount(1)
  await expect(progress.locator('.week-goal-line')).toContainText('Be strong')
  await expect(progress.locator('.week-goal-count')).toHaveText('0 of 3')
  await expect(progress.locator('.week-goal-pacing')).not.toBeEmpty()
  await expect(progress).not.toContainText(/behind|warning|missed|late/i)
})

// WEEK-04 The bank
test('the bank lists what is not on a day, as chips', async ({ page, seed }) => {
  await setUp(seed)
  await openWeek(page)

  const bank = page.getByRole('region', { name: 'Bank · 2 not on a day' })
  await expect(bank.locator('.week-chip')).toHaveText(['Fix the gate', 'Buy stamps'], { useInnerText: true })
})

// WEEK-06 Open a day
test('a day opens like Today, with its way back, and + preselects that day', async ({ page, seed }) => {
  await setUp(seed)
  await openWeek(page)

  await dayButton(page, 'Thu').click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Thursday/)
  await expect(page.getByRole('button', { name: /This week/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pull from bank' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Add' }).click()
  const add = page.getByRole('dialog')
  await expect(add.getByRole('radio', { name: 'On a day' })).toBeChecked()
  await expect(add.getByLabel('Day', { exact: true })).toHaveValue('2026-12-17')
})

test('+ on an opened today still preselects On a day, not On today', async ({ page, seed }) => {
  await setUp(seed)
  await openWeek(page)

  await dayButton(page, 'Wed').click()
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Add' }).click()

  const add = page.getByRole('dialog')
  await expect(add.getByRole('radio', { name: 'On a day' })).toBeChecked()
  await expect(add.getByLabel('Day', { exact: true })).toHaveValue(TODAY)
})

// WEEK-13 The tab bar
test('the tab bar is Today, Week, Add and Aspirations; Add is never current and opens over the screen', async ({ page, seed }) => {
  await setUp(seed)
  await openWeek(page)

  const tabs = page.getByRole('navigation', { name: 'Screens' }).getByRole('button')
  await expect(tabs).toHaveText(['Today', 'Week', '+', 'Aspirations'], { useInnerText: true })
  await expect(page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Add' })).not.toHaveAttribute('aria-current', /.+/)
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Add' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This week')
})

// WEEK-14 The open screen is remembered
test('an opened day is still open after a reload, with its way back', async ({ page, seed }) => {
  await setUp(seed)
  await openWeek(page)
  await dayButton(page, 'Fri').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Friday/)

  await reloadApp(page)

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Friday/)
  await page.getByRole('button', { name: /This week/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This week')
})

const SATURDAY = '2026-12-19'
const SUNDAY = '2026-12-20'

async function fill(seed: Seed, day: string, count: number) {
  for (let n = 1; n <= count; n += 1) await seed.task({ title: `Errand ${day.slice(-2)}-${n}`, day })
}

// WEEK-08 Full
test('a day holding its share reads Full, and a fifth is still added', async ({ page, seed }) => {
  await setUp(seed)
  await fill(seed, SATURDAY, 4)
  await openWeek(page)
  await expect(dayButton(page, 'Sat').locator('.week-day-mark')).toHaveText('Full')

  const add = await openAdd(page)
  await add.getByLabel('What', { exact: true }).fill('Wash the car')
  await add.getByText('On a day', { exact: true }).click()
  await add.getByLabel('Day', { exact: true }).fill(SATURDAY)
  await add.getByRole('button', { name: 'Save' }).click()

  await expect(dayButton(page, 'Sat')).toContainText('Wash the car')
  await expect(dayButton(page, 'Sat').locator('.week-day-mark')).toHaveText('Full')
  // The add is queued: the server has it once it's sent.
  await expect.poll(async () => (await seed.week(WEEK)).tasks.filter((task) => task.plannedDay === SATURDAY)).toHaveLength(5)
})

// WEEK-09 Done
test('a day with everything checked off reads done', async ({ page, seed }) => {
  await setUp(seed)
  await openApp(page)
  const todays = page.getByRole('checkbox')
  await expect(todays).not.toHaveCount(0)
  for (const box of await todays.all()) await box.click()

  await goTo(page, 'Week')

  await expect(dayButton(page, 'Wed').locator('.week-day-mark')).toHaveText('done')
})

// WEEK-10 Intensity
test('intensity saves on tap and moves where Full falls, never the tasks', async ({ page, seed }) => {
  await setUp(seed)
  await fill(seed, SATURDAY, 3)
  await fill(seed, SUNDAY, 6)
  const placed = async () => (await seed.week(WEEK)).tasks.map((task) => `${task.title}|${task.plannedDay}`).sort()
  const before = await placed()
  const fullOn = async (day: string) => (await dayButton(page, day).locator('.week-day-mark', { hasText: 'Full' }).count()) === 1

  await openApp(page)
  await openSettings(page)
  await expect(page.getByText('Sets how full days are and how much is free.')).toBeVisible()
  await expect(page.locator('#intensity-easingOff-cap')).toContainText('3')
  await expect(page.locator('#intensity-normal-cap')).toContainText('4')
  await expect(page.locator('#intensity-goingHard-cap')).toContainText('6')
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)

  const choose = async (label: string) => {
    await openSettings(page)
    await page.getByText(label, { exact: true }).click()
    await expect(page.getByRole('radio', { name: label })).toBeChecked()
    await goTo(page, 'Week')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This week')
  }

  await goTo(page, 'Week')
  expect([await fullOn('Sat'), await fullOn('Sun')]).toEqual([false, true])
  await choose('Easing off')
  await expect.poll(async () => [await fullOn('Sat'), await fullOn('Sun')]).toEqual([true, true])
  await choose('Going hard')
  await expect.poll(async () => [await fullOn('Sat'), await fullOn('Sun')]).toEqual([false, true])
  await choose('Normal')
  await expect.poll(async () => [await fullOn('Sat'), await fullOn('Sun')]).toEqual([false, true])

  expect(await placed()).toEqual(before)
})

// WEEK-11 Settings shows the rest
test('Settings shows the fixed week start, the planning time, notifications, export and sign-out', async ({ page }) => {
  let askedForNotifications = false
  await page.exposeFunction('askedForNotifications', () => {
    askedForNotifications = true
  })
  await page.addInitScript(() => {
    if ('Notification' in window) {
      Notification.requestPermission = () => {
        void (window as unknown as { askedForNotifications: () => void }).askedForNotifications()
        return Promise.resolve('default')
      }
    }
  })
  await openApp(page)
  await openSettings(page)

  await expect(page.getByText('Weeks start on Monday.', { exact: true })).toBeVisible()
  await expect(page.getByRole('combobox', { name: "If I haven't planned next week, plan it" })).toBeVisible()
  await expect(page.locator('.settings-row', { hasText: 'Notifications' })).toContainText('Off')
  await expect(page.getByRole('combobox', { name: /Notifications/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Export my data' }).click()
  await expect(page.getByText('Coming later.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Account' }).getByRole('button', { name: 'Sign out' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Aspirations' })).toHaveAttribute('aria-current', /.+/)
  expect(askedForNotifications).toBe(false)

  await page.getByRole('button', { name: /Aspirations/ }).first().click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aspirations')
})

// WEEK-12 A failed intensity save
test('a failed intensity save says so, and the choice goes back', async ({ page, context }) => {
  await openApp(page)
  await openSettings(page)
  await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked()

  await context.setOffline(true)
  await page.getByText('Easing off', { exact: true }).click()

  await expect(page.getByText("Couldn't save that. Try again.")).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked()
})

// WEEK-15 The Add sheet's messages
test("the Add sheet says where a task went: this week's bank, or the week it's due", async ({ page, seed }) => {
  await setUp(seed)
  await openWeek(page)
  const addToBank = async (title: string, due?: string) => {
    const add = await openAdd(page)
    await add.getByLabel('What', { exact: true }).fill(title)
    await add.getByText('In the bank', { exact: true }).click()
    if (due) await add.getByLabel('Due by (optional)').fill(due)
    await add.getByRole('button', { name: 'Save' }).click()
  }

  await addToBank('Renew the registration')
  await expect(page.getByText("Added to this week's bank.")).toBeVisible()
  await addToBank('Book the plumber', '2026-12-26')
  await expect(page.getByText("Saved. It joins the week it's due.")).toBeVisible()
  await addToBank('Return the library books', TODAY)
  await expect(page.getByText("Added to this week's bank.")).toBeVisible()

  await goTo(page, 'Aspirations')
  await page.getByRole('button', { name: /Keep life running/ }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Book the plumber' })).toContainText('Later')
})

test.describe('with the service worker off, so a read can be held', () => {
  test.use({ serviceWorkers: 'block' })

  // Expected to fail until #160: the opening read lands after the tap and puts Normal back, and
  // nothing reads again after the save. When #160 lands this passes, and `test.fail` comes off.
  test('a choice made while Settings is still reading stays chosen', async ({ page }) => {
    test.fail()
    await openApp(page)
    await openSettings(page) // keeps Settings' response on the phone
    await goTo(page, 'Today')

    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    let answered = () => {}
    const oldAnswer = new Promise<void>((resolve) => (answered = resolve))
    // The read gets its answer from the server before the tap, and lands only when released.
    await page.route('**/api/settings', async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const response = await route.fetch()
      answered()
      await held
      await route.fulfill({ response })
    })
    await goTo(page, 'Aspirations')
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked() // from the phone
    await oldAnswer

    await page.getByText('Easing off', { exact: true }).click()
    await expect.poll(async () => (await read<{ intensity: string }>(page.request, '/api/settings')).intensity).toBe('easingOff')
    // Easing off is still chosen until the old answer lands, so wait for it, and a render, first.
    const landed = page.waitForResponse((response) => response.url().endsWith('/api/settings') && response.request().method() === 'GET')
    release()
    await landed
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

    await expect(page.getByRole('radio', { name: 'Easing off' })).toBeChecked()
  })
})
