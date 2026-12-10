import type { Page } from '@playwright/test'
import { expect, openApp } from './fixtures'

// Getting around the app as a person does: the tab bar, then the screen's own heading.

export async function goTo(page: Page, tab: 'Today' | 'Week' | 'Aspirations') {
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: tab }).click()
}

/** Opens the app on Week, this week, once its reads have landed. */
export async function openWeek(page: Page) {
  await openApp(page)
  // Week shows the stored week first; wait for its fresh read, as a tap before it can miss.
  const reading = page.waitForResponse(
    async (response) =>
      /\/api\/weeks\/[\d-]+$/.test(response.url()) &&
      response.request().method() === 'GET' &&
      ((await response.json()) as { isCurrent: boolean }).isCurrent,
  )
  await goTo(page, 'Week')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This week')
  await reading
}

/** The Add sheet, from the tab bar's +. */
export async function openAdd(page: Page) {
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Add' }).click()
  return page.getByRole('dialog')
}

/** Settings, through Aspirations' gear, as a person gets there. */
export async function openSettings(page: Page) {
  await goTo(page, 'Aspirations')
  // A choice tapped before the opening read lands is put back by it (#160), so wait for that read.
  const reading = page.waitForResponse((response) => response.url().endsWith('/api/settings') && response.request().method() === 'GET')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings')
  await reading
}

/** A goal's page, from its row on the Aspirations tab, once the tab's goals have been read: the
 * stored list shows first, and a goal reached since moves to Past goals as the read lands. */
export async function openGoal(page: Page, label: string) {
  const reading = page.waitForResponse((response) => response.url().endsWith('/api/goals') && response.request().method() === 'GET')
  await goTo(page, 'Aspirations')
  await reading
  await page.locator('.goal-row', { hasText: label }).first().click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(label)
}

/** Week's ‹ or ›, once the week stepped to has been read: a week that isn't stored remounts
 * Week as its read lands, and a tap before then is lost. */
export async function stepWeek(page: Page, button: 'Next week' | 'Previous week') {
  const reading = page.waitForResponse(
    (response) => /\/api\/weeks\/[\d-]+$/.test(response.url()) && response.request().method() === 'GET',
  )
  await page.getByRole('button', { name: button, exact: true }).click()
  await reading
  await expect(page.getByRole('region', { name: 'Days' })).toBeVisible()
}
