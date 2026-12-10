import { expect, test } from './fixtures'

// TODAY-01 An empty Today
test('a fresh user sees a calm empty day', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByText('Nothing planned today. The day is yours.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pull from bank' })).toBeVisible()
  await expect(page.getByText('Start with what matters to you')).toBeVisible()
  await expect(page.getByText(/of 0 done/)).toHaveCount(0)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
})
