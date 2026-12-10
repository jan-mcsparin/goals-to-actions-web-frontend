import { expect, openApp, reloadApp, test } from './fixtures'
import { read } from './request'

type Week = { isCurrent: boolean; tasks: { title: string; plannedDay: string | null }[] }

test('Today is the day the test starts at, for the phone and the API', async ({ page, seed }) => {
  await seed.task({ title: 'Fill out my ballot', day: '2026-12-16' })
  const weekRead = page.waitForResponse((response) => response.url().endsWith('/api/weeks/2026-12-14'))

  await openApp(page)

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Wednesday')
  await expect(page.getByRole('checkbox', { name: 'Fill out my ballot' })).toBeVisible()
  // The browser's own read carries the moment: on the real date this week isn't current.
  expect(((await (await weekRead).json()) as Week).isCurrent).toBe(true)
})

test.describe('late in the week', () => {
  test.use({ now: '2026-12-20T10:00' }) // Sunday, eleven days after these tests were written

  test("the API's today is the test's: a day before it goes to the bank", async ({ page, seed }) => {
    await seed.task({ title: 'Return library book', day: '2026-12-18' })

    const week = await read<Week>(page.request, '/api/weeks/2026-12-14')

    expect(week.isCurrent).toBe(true)
    expect(week.tasks.find((task) => task.title === 'Return library book')?.plannedDay).toBeNull()
  })
})

test.describe('around midnight', () => {
  test.use({ now: '2026-12-13T23:30' })

  // The phone and the API agree on the day either side of midnight, in the person's zone.
  test('late on Sunday is Sunday, and just after midnight is Monday', async ({ page, at, seed }) => {
    await seed.task({ title: 'Lay out gym clothes', day: '2026-12-13' })
    await openApp(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Sunday')
    await expect(page.getByRole('checkbox', { name: 'Lay out gym clothes' })).toBeVisible()

    await at('2026-12-14T00:30')
    await reloadApp(page)

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Monday')
    await expect(page.getByText('Nothing planned today. The day is yours.')).toBeVisible()
  })
})

test.describe('just before midnight', () => {
  test.use({ now: '2026-12-14T23:58' })

  // TIME-14 Today follows the date
  // Expected to fail until #8: Today keeps the day the app opened on (App.tsx). When #8 lands
  // this passes, Playwright reports it, and `test.fail` comes off.
  test('Today follows the date past midnight without a reload', async ({ page, at }) => {
    test.fail()
    await openApp(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Monday')

    await at('2026-12-15T00:01')

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Tuesday', { timeout: 1000 })
  })
})
