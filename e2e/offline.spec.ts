import { expect, openApp, reloadApp, test } from './fixtures'
import { write } from './request'
import { goTo, openAdd, openGoal, openSettings, openWeek } from './screens'

const TODAY = '2026-12-16'
const WEEK = '2026-12-14'

let stampsId: string

test.beforeEach(async ({ page, seed }) => {
  await seed.task({ title: 'Call the bank', day: TODAY, timeOfDay: { kind: 'at', time: '11:00' } })
  stampsId = await seed.task({ title: 'Buy stamps', day: TODAY })
  await seed.task({ title: 'Water the plants', day: TODAY })
  await openApp(page)
  await expect(page.getByRole('checkbox', { name: 'Call the bank' })).toBeVisible()
})

// OFF-02 Check off offline; OFF-05 Back online, it sends
test('a check-off made offline shows at once, waits, and is sent back online', async ({ page, context, seed }) => {
  const bank = page.getByRole('checkbox', { name: 'Call the bank' })
  await context.setOffline(true)

  await bank.click()

  await expect(bank).toBeChecked()
  await expect(page.getByText('1 change waiting to send')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await context.setOffline(false)

  await expect(page.getByText('1 change waiting to send')).toHaveCount(0)
  const stateOnServer = async () => (await seed.week(WEEK)).tasks.find((task) => task.title === 'Call the bank')?.state
  await expect.poll(stateOnServer).toBe('done')
  await reloadApp(page)
  await expect(page.getByRole('checkbox', { name: 'Call the bank' })).toBeChecked()
})

// Settles spec decision 4: WebKit's service worker opens the app offline, from what's stored.
test('offline, a reload opens Today from what the phone stored', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)

  await page.reload()

  await expect(page.getByRole('checkbox', { name: 'Call the bank' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Water the plants' })).toBeVisible()
})

// OFF-01 Today opens from what's stored
test("Today draws from what's stored before the week's read answers", async ({ page }) => {
  let answer: () => void = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/api/weeks/**', async (route) => {
    await held
    await route.continue()
  })
  const weekRead = page.waitForRequest('**/api/weeks/**')

  await page.reload()
  await weekRead

  await expect(page.getByRole('checkbox', { name: 'Call the bank' })).toBeVisible()
  await expect(page.getByText('Loading…')).toHaveCount(0)
  answer()
  await expect(page.getByRole('checkbox', { name: 'Water the plants' })).toBeVisible()
})

// OFF-06 A change that no longer applies
test('a check-off for a task deleted elsewhere is dropped quietly', async ({ page, context }) => {
  const stamps = page.getByRole('checkbox', { name: 'Buy stamps' })
  await context.setOffline(true)
  await stamps.click()
  await expect(stamps).toBeChecked()
  await expect(page.getByText('1 change waiting to send')).toBeVisible()

  // A second device, online, deletes it. The test's own requests don't go through the page.
  await write(page.request, 'delete', `/api/tasks/${stampsId}`)
  await context.setOffline(false)

  await expect(page.getByRole('checkbox', { name: 'Buy stamps' })).toHaveCount(0)
  await expect(page.getByText(/waiting to send/)).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(/couldn.t|didn.t|no longer/i)).toHaveCount(0)
})

// OFF-01b A stored screen stays quiet offline
test('offline, stored screens show what was stored and say nothing; Coming up and other weeks need a connection', async ({
  page,
  context,
  seed,
}) => {
  await seed.beStrong(2)
  await reloadApp(page)
  // Each opened once online, so the phone has them.
  await openWeek(page)
  await openGoal(page, 'Be strong')
  await openSettings(page)
  await expect(page.getByLabel("If I haven't planned next week, plan it")).toBeVisible() // read, so kept
  await page.evaluate(() => navigator.serviceWorker.ready)

  await context.setOffline(true)
  await page.reload()
  const heading = page.getByRole('heading', { level: 1 })
  const quiet = () => expect(page.getByText(/Couldn.t load/)).toHaveCount(0)
  await expect(heading).toHaveText('Settings')
  await expect(page.getByLabel("If I haven't planned next week, plan it")).toBeVisible()
  await quiet()

  await goTo(page, 'Week')
  await expect(heading).toHaveText('This week')
  await expect(page.getByRole('region', { name: 'Days' })).toContainText('Lifting session')
  await quiet()
  await page.getByRole('button', { name: 'Coming up ›' }).click()
  await expect(page.getByText("Coming up needs a connection. It'll show once you're back online.")).toBeVisible()
  await goTo(page, 'Week')
  await expect(heading).toHaveText('This week')
  await page.getByRole('button', { name: 'Next week', exact: true }).click()
  await expect(page.getByText("Other weeks need a connection. They'll show once you're back online.")).toBeVisible()

  await goTo(page, 'Aspirations')
  await expect(page.locator('.goal-row', { hasText: 'Be strong' })).toBeVisible()
  await quiet()
  await page.locator('.goal-row', { hasText: 'Be strong' }).click()
  await expect(heading).toHaveText('Be strong')
  await expect(page.getByRole('button', { name: 'Edit goal' })).toBeVisible()
  await quiet()
  await context.setOffline(false)
})

// OFF-03 More changes offline
test('offline, a move to the bank, a placing and a new task each show at once, and the waiting count climbs', async ({
  page,
  context,
  seed,
}) => {
  await seed.task({ title: 'Fix the gate' })
  await reloadApp(page)
  await context.setOffline(true)

  await page.getByRole('button', { name: 'Water the plants', exact: true }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByText('In the bank', { exact: true }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('checkbox', { name: 'Water the plants' })).toHaveCount(0)
  await expect(page.getByText('1 change waiting to send')).toBeVisible()

  await goTo(page, 'Week')
  await page.getByRole('region', { name: /^Bank · / }).getByRole('button', { name: 'Fix the gate', exact: true }).click()
  await sheet.getByText('On a day', { exact: true }).click()
  await sheet.getByLabel('Day', { exact: true }).fill('2026-12-18')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('region', { name: 'Days' }).getByRole('button', { name: /^Fri / })).toContainText('Fix the gate')

  // The waiting line is Today's.
  await goTo(page, 'Today')
  await expect(page.getByText('2 changes waiting to send')).toBeVisible()
  // With no aspiration yet, + opens on Aspiration.
  const add = await openAdd(page)
  await add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Task' }).click()
  await add.getByLabel('What', { exact: true }).fill('Post the letter')
  await add.getByText('On today', { exact: true }).click()
  await add.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Added to today.')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Post the letter' })).toBeVisible()
  await expect(page.getByText('3 changes waiting to send')).toBeVisible()

  await context.setOffline(false)
  await expect(page.getByText(/waiting to send/)).toHaveCount(0)
  const where = async (title: string) => (await seed.week(WEEK)).tasks.find((task) => task.title === title)?.plannedDay
  await expect.poll(() => where('Water the plants')).toBeNull()
  await expect.poll(() => where('Fix the gate')).toBe('2026-12-18')
  await expect.poll(() => where('Post the letter')).toBe(TODAY)
})

test.describe('with the service worker off, so a request fails as offline', () => {
  test.use({ serviceWorkers: 'block' })

  // OFF-04 What needs a connection (deleting offline is DEL-08's, in deleting.spec.ts)
  test("offline, adding a goal, pausing one and editing a recurring item each say they couldn't save, and nothing is lost", async ({
    page,
    context,
    seed,
  }) => {
    await seed.beStrong(2)
    await seed.item({ name: 'Laundry', schedule: { kind: 'flexible', times: 1, period: 'week' }, startsOn: TODAY })
    await reloadApp(page)
    // Keep life running opened once online, so the phone has it.
    await goTo(page, 'Aspirations')
    await page.getByRole('button', { name: /^Keep life running/ }).click()
    await expect(page.locator('.upkeep-row', { hasText: 'Laundry' })).toBeVisible()
    await page.getByRole('button', { name: 'Back to Aspirations' }).click()
    await openGoal(page, 'Be strong')
    await context.setOffline(true)
    await page.route('**/api/**', (route) => route.abort('internetdisconnected'))

    await page.getByRole('button', { name: 'Pause' }).click()
    await expect(page.getByText("Couldn't save that. Try again.")).toBeVisible()
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()

    await goTo(page, 'Aspirations')
    await page.getByRole('button', { name: /^Keep life running/ }).click()
    await page.locator('.upkeep-row', { hasText: 'Laundry' }).click()
    const edit = page.getByRole('dialog', { name: 'Edit recurring item' })
    await edit.getByRole('textbox', { name: 'Name' }).fill('Laundry and towels')
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(edit.getByRole('status')).toHaveText("Couldn't save that. Try again.")
    await expect(edit.getByRole('textbox', { name: 'Name' })).toHaveValue('Laundry and towels')
    await edit.getByRole('button', { name: 'Cancel' }).click()

    const add = await openAdd(page)
    await add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Goal' }).click()
    await add.locator('.goal-type-card', { hasText: 'One-off' }).click()
    await add.getByRole('textbox', { name: 'Goal', exact: true }).fill('Clear the garage')
    await add.getByRole('textbox', { name: 'Done when' }).fill('The car fits')
    await add.getByRole('button', { name: 'Save' }).click()
    await expect(add.getByRole('status')).toHaveText("Couldn't save that. Try again.")
    await expect(add.getByRole('textbox', { name: 'Goal', exact: true })).toHaveValue('Clear the garage')

    await page.unroute('**/api/**')
    await context.setOffline(false)
  })
})
