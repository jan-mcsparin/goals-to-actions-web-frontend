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

/** The Add sheet, from the tab bar's +. */
export async function openAdd(page: Page) {
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Add' }).click()
  return page.getByRole('dialog')
}

/** Settings, through Aspirations' gear, as a person gets there. */
export async function openSettings(page: Page) {
  await goTo(page, 'Aspirations')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings')
  // A choice tapped before the opening read lands is put back by it (#160).
  await page.waitForLoadState('networkidle')
}
