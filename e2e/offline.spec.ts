import { expect, openApp, test } from './fixtures'
import { ZONE } from './moments'

const WEDNESDAY = '2026-12-16'

test.beforeEach(async ({ page, at, seed }) => {
  await at(`${WEDNESDAY}T09:00`)
  await seed.task({ title: 'Call the bank', day: WEDNESDAY, timeOfDay: { kind: 'at', time: '11:00' } })
  await seed.task({ title: 'Water the plants', day: WEDNESDAY })
  await openApp(page)
  await expect(page.getByRole('checkbox', { name: 'Call the bank' })).toBeVisible()
})

async function stateOnServer(page: import('@playwright/test').Page, title: string) {
  const response = await page.request.get('/api/weeks/2026-12-14', { headers: { 'X-Time-Zone': ZONE } })
  const week = (await response.json()) as { tasks: { title: string; state: string }[] }
  return week.tasks.find((task) => task.title === title)?.state
}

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
  await expect.poll(() => stateOnServer(page, 'Call the bank')).toBe('done')
  await page.reload()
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
