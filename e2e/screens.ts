import type { Page } from '@playwright/test'
import { expect, openApp } from './fixtures'

// Getting around the app as a person does: the tab bar, then the screen's own heading.

export async function goTo(page: Page, tab: 'Today' | 'Week' | 'Aspirations') {
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: tab }).click()
}

/** Opens the app on Week, this week, once its reads have landed. */
export async function openWeek(page: Page) {
  await openApp(page)
  await goTo(page, 'Week')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This week')
  await page.waitForLoadState('networkidle')
}
