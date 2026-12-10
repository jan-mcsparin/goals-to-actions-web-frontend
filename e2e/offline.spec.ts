import { expect, openApp, reloadApp, test } from './fixtures'
import { read, write } from './request'

const TODAY = '2026-12-16'
const WEEK = '2026-12-14'

type Week = { tasks: { title: string; state: string }[] }

let stampsId: string

test.beforeEach(async ({ page, seed }) => {
  await seed.task({ title: 'Call the bank', day: TODAY, timeOfDay: { kind: 'at', time: '11:00' } })
  stampsId = await seed.task({ title: 'Buy stamps', day: TODAY })
  await seed.task({ title: 'Water the plants', day: TODAY })
  await openApp(page)
  await expect(page.getByRole('checkbox', { name: 'Call the bank' })).toBeVisible()
})

// OFF-02 Check off offline; OFF-05 Back online, it sends
test('a check-off made offline shows at once, waits, and is sent back online', async ({ page, context }) => {
  const bank = page.getByRole('checkbox', { name: 'Call the bank' })
  await context.setOffline(true)

  await bank.click()

  await expect(bank).toBeChecked()
  await expect(page.getByText('1 change waiting to send')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await context.setOffline(false)

  await expect(page.getByText('1 change waiting to send')).toHaveCount(0)
  const stateOnServer = async () =>
    (await read<Week>(page.request, `/api/weeks/${WEEK}`)).tasks.find((task) => task.title === 'Call the bank')?.state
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
  await expect(page.getByRole('status')).toHaveCount(0)
})
