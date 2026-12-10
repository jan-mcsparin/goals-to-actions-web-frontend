import type { Page } from '@playwright/test'
import { expect, openApp, test } from './fixtures'

// Chromium only: its virtual authenticator stands in for Face ID (WebKit has none).
test.use({ startSignedIn: false })

test.beforeEach(async ({ page, context }) => {
  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
})

const today = (page: Page) => page.getByRole('heading', { level: 1, name: /^Today · / })

async function signInWithCode(page: Page, code: string) {
  await openApp(page)
  await page.getByRole('button', { name: 'New device? Use a one-time code' }).click()
  await page.getByLabel('One-time code').fill(code)
  await page.getByRole('button', { name: 'Continue' }).click()
}

// SIGN-03 A good code and a passkey
test('a good code, then a passkey, goes into the app on Today', async ({ page, user }) => {
  await signInWithCode(page, user.code)

  await expect(page.getByText('Code accepted')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Add a passkey to this device' })).toBeVisible()
  await page.getByRole('button', { name: /Add passkey/ }).click()

  await expect(today(page)).toBeVisible()
})

// SIGN-05 Sign in with the kept passkey
test('signed out, the kept passkey signs straight back in', async ({ page, user }) => {
  await signInWithCode(page, user.code)
  await page.getByRole('button', { name: /Add passkey/ }).click()
  await expect(today(page)).toBeVisible()

  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Aspirations' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in with Face ID' })).toBeVisible()

  await page.getByRole('button', { name: 'Sign in with Face ID' }).click()

  // Straight back in, on the screen that was open.
  await expect(page.getByRole('navigation', { name: 'Screens' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with Face ID' })).toHaveCount(0)
})
