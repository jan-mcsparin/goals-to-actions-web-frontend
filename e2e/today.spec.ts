import { expect, openApp, test } from './fixtures'

// TODAY-01 An empty Today
test('a fresh user sees a calm empty day', async ({ page }) => {
  await openApp(page)

  await expect(page.getByText('Nothing planned today. The day is yours.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pull from bank' })).toBeVisible()
  await expect(page.getByText('Start with what matters to you')).toBeVisible()
  await expect(page.getByText(/of 0 done/)).toHaveCount(0)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
})

// TODAY-05 Check off and undo
test('check off and undo', async ({ page, at, seed }) => {
  await at('2026-12-16T09:00')
  await seed.task({ title: 'Call the bank', day: '2026-12-16', timeOfDay: { kind: 'at', time: '11:00' } })
  await seed.task({ title: 'Fill out my ballot', day: '2026-12-16' })
  await seed.task({ title: 'Water the plants', day: '2026-12-16' })
  await openApp(page)
  const rows = page.getByRole('checkbox')
  await expect(rows).toHaveCount(3)
  const ballot = page.getByRole('checkbox', { name: 'Fill out my ballot' })

  await ballot.click()

  await expect(ballot).toBeChecked()
  await expect(page.getByText('1 of 3 done')).toBeVisible()
  await expect(rows.last()).toHaveAccessibleName('Fill out my ballot')

  await ballot.click()

  await expect(ballot).not.toBeChecked()
  await expect(page.getByText('0 of 3 done')).toBeVisible()
  await expect(rows.nth(1)).toHaveAccessibleName('Fill out my ballot')
})
