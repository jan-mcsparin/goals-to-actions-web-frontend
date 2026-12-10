import { expect, openApp, reloadApp, test } from './fixtures'
import { read } from './request'

const TODAY = '2026-12-16'
const WEEK = '2026-12-14'

type Week = { tasks: { title: string; state: string }[] }

test.beforeEach(async ({ page, seed }) => {
  await seed.task({ title: 'Call the bank', day: TODAY, timeOfDay: { kind: 'at', time: '11:00' } })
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
