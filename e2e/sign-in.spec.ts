import type { CDPSession, Page } from '@playwright/test'
import { expect, openApp, reloadApp, test } from './fixtures'
import type { Seed } from './seed'

// Chromium only: its virtual authenticator stands in for Face ID (WebKit has none).
test.use({ startSignedIn: false })

// The virtual authenticator, so a test can make Face ID refuse.
let cdp: CDPSession
let authenticatorId: string

test.beforeEach(async ({ page, context }) => {
  cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  ;({ authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  }))
})

const today = (page: Page) => page.getByRole('heading', { level: 1, name: /^Today · / })

const TODAY = '2026-12-16'
const sheet = (page: Page) => page.getByRole('dialog')
const faceId = (page: Page) => page.getByRole('button', { name: 'Sign in with Face ID' })

/** Signed in with the code, and a passkey added: on Today. */
async function signInWithPasskey(page: Page, code: string) {
  await signInWithCode(page, code)
  await page.getByRole('button', { name: /Add passkey/ }).click()
  await expect(today(page)).toBeVisible()
}

async function openSettings(page: Page) {
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Aspirations' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings')
}

async function threeTasks(seed: Seed, page: Page) {
  for (const title of ['Call the bank', 'Water the plants', 'Buy stamps']) await seed.task({ title, day: TODAY })
  await reloadApp(page)
  await expect(page.getByRole('checkbox', { name: 'Buy stamps' })).toBeVisible()
}

/** A task's state on the server; undefined until the test's requests are signed in again. */
const stateOf = (seed: Seed, title: string) =>
  seed.week('2026-12-14').then(
    (week) => week.tasks.find((task) => task.title === title)?.state,
    () => undefined,
  )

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

  // Straight back in, on Today: the screen that was open went with the sign-out.
  await expect(today(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with Face ID' })).toHaveCount(0)
})

// SIGN-01 The sign-in page; SIGN-02 A wrong code
test('the sign-in page offers Face ID and a code, and a wrong code is told calmly', async ({ page }) => {
  await openApp(page)
  await expect(page.locator('.sign-in-welcome svg')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).not.toBeEmpty()
  await expect(page.getByText('Small steps today toward who you want to be.')).toBeVisible()
  await expect(faceId(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'New device? Use a one-time code' })).toBeVisible()

  await page.getByRole('button', { name: 'New device? Use a one-time code' }).click()
  await page.getByLabel('One-time code').fill('AAAA-AAAA-AAAA-AAAA-AAAA')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByLabel('One-time code')).toHaveAccessibleDescription(
    "That code didn't work. It may already have been used, or be more than ten minutes old. Ask for a new one.",
  )
  await expect(page.getByRole('alert')).toHaveCount(0)
})

// SIGN-04 A cancelled passkey
test('a passkey that doesn’t finish says try again, and the next try signs in', async ({ page, user }) => {
  await signInWithPasskey(page, user.code)
  await openSettings(page)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await sheet(page).getByRole('button', { name: 'Sign out' }).click()
  await expect(faceId(page)).toBeVisible()

  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false })
  await faceId(page).click()
  await expect(page.getByRole('status')).toHaveText("Sign-in didn't finish. Try again when you're ready.")

  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true })
  await faceId(page).click()
  await expect(today(page)).toBeVisible()
})

// SESS-01 The session-ended sheet; SESS-02 Not now; SESS-03 Sign back in. The session ends as
// `end-sessions` ends it: the next request has no session.
test('an ended session keeps the screen and the changes, waits after Not now, and sends once back in', async ({
  page,
  context,
  user,
  seed,
}) => {
  await signInWithPasskey(page, user.code)
  await threeTasks(seed, page)

  await context.setOffline(true)
  await page.getByRole('checkbox', { name: 'Call the bank' }).click()
  await expect(page.getByText('1 change waiting to send')).toBeVisible()
  await context.clearCookies()
  // Back online, the waiting change is sent and refused: the sheet, over the same screen.
  await context.setOffline(false)

  const ended = page.getByRole('dialog', { name: 'Sign in to keep saving' })
  await expect(ended).toContainText("Everything you did is safe on this phone: 1 change will send as soon as you're back in.")
  await expect(ended.getByRole('button')).toHaveText(['Sign in with Face ID', 'Not now'])
  await expect(today(page)).toBeVisible()

  // SESS-02
  await ended.getByRole('button', { name: 'Not now' }).click()
  await expect(ended).toBeHidden()
  const banner = page.getByText(/^Not signed in/)
  await expect(banner).toHaveText('Not signed in · 1 change waiting')
  await page.getByRole('checkbox', { name: 'Water the plants' }).click()
  await expect(banner).toHaveText('Not signed in · 2 changes waiting')
  await page.getByRole('checkbox', { name: 'Buy stamps' }).click()
  await expect(page.getByRole('checkbox', { name: 'Buy stamps' })).toBeChecked()
  await expect(banner).toHaveText('Not signed in · 3 changes waiting')
  await expect(ended).toBeHidden()

  // SESS-03
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(banner).toHaveCount(0)
  await expect(page.getByText(/waiting to send/)).toHaveCount(0)
  for (const title of ['Call the bank', 'Water the plants', 'Buy stamps']) {
    await expect.poll(() => stateOf(seed, title)).toBe('done')
    await expect(page.getByRole('checkbox', { name: title })).toBeChecked()
  }
})

// OUT-01 Sign out with nothing waiting; OUT-03 What signing out clears
test('signing out says what it clears; back in, the app opens on Today and keeps the view choice', async ({ page, user, seed }) => {
  await signInWithPasskey(page, user.code)
  await threeTasks(seed, page)
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'By goal' }).click()
  await openSettings(page)
  await page.getByRole('button', { name: 'Sign out' }).click()
  const out = page.getByRole('dialog', { name: 'Sign out of this device?' })
  await expect(out).toContainText("This clears what's stored on this device. Your aspirations, goals and history stay safe on the server")
  await expect(out.getByRole('status')).toHaveCount(0)
  await out.getByRole('button', { name: 'Sign out' }).click()
  await expect(faceId(page)).toBeVisible()

  // OUT-03
  await faceId(page).click()
  await expect(today(page)).toBeVisible()
  await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'By goal' })).toHaveAttribute('aria-pressed', 'true')
})

// OUT-02 Sign out with changes that can't send
test("signing out with a change that can't send warns first; Cancel keeps it, and online it sends then signs out", async ({
  page,
  context,
  user,
  seed,
}) => {
  await signInWithPasskey(page, user.code)
  await threeTasks(seed, page)
  await openSettings(page)
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Today' }).click()

  await context.setOffline(true)
  await page.getByRole('checkbox', { name: 'Call the bank' }).click()
  await expect(page.getByText('1 change waiting to send')).toBeVisible()
  await openSettings(page)
  await page.getByRole('button', { name: 'Sign out' }).click()
  const out = page.getByRole('dialog', { name: 'Sign out of this device?' })
  await out.getByRole('button', { name: 'Sign out' }).click()
  await expect(out.getByRole('status')).toHaveText("1 change hasn't been sent yet. Signing out deletes it from this phone.")
  await expect(out.getByRole('button', { name: 'Sign out anyway' })).toBeVisible()
  await out.getByRole('button', { name: 'Cancel' }).click()
  await expect(out).toBeHidden()

  // Sent once back online, or by signing out, which sends first: either way before the sign-in page.
  const sent = page.waitForResponse((response) => /\/api\/tasks\/[^/]+\/check-off$/.test(response.url()) && response.ok())
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(out.getByRole('status')).toHaveCount(0)
  await out.getByRole('button', { name: 'Sign out' }).click()
  await expect(faceId(page)).toBeVisible()
  await sent
})
