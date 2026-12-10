import { expect, openApp, test } from './fixtures'

test('Today is the day `at` names, for the phone and the API', async ({ page, at, seed }) => {
  await at('2026-12-16T09:00') // a Wednesday
  await seed.task({ title: 'Fill out my ballot', day: '2026-12-16' })

  await openApp(page)

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Wednesday')
  await expect(page.getByRole('checkbox', { name: 'Fill out my ballot' })).toBeVisible()
})

// The phone and the API agree on the day either side of midnight, in the person's zone.
test('late on Sunday is Sunday, and just after midnight is Monday', async ({ page, at, seed }) => {
  await at('2026-12-13T23:30')
  await seed.task({ title: 'Lay out gym clothes', day: '2026-12-13' })
  await openApp(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Sunday')
  await expect(page.getByRole('checkbox', { name: 'Lay out gym clothes' })).toBeVisible()

  await at('2026-12-14T00:30')
  await page.reload()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Monday')
  await expect(page.getByText('Nothing planned today. The day is yours.')).toBeVisible()
})

// TIME-14 Today follows the date
// Expected to fail until #8: Today keeps the day the app opened on (App.tsx). When #8 lands this
// passes, Playwright reports it, and `test.fail` comes off.
test('Today follows the date past midnight without a reload', async ({ page, at }) => {
  test.fail()
  await at('2026-12-14T23:58')
  await openApp(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Monday')

  await at('2026-12-15T00:01')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · Tuesday')
})
