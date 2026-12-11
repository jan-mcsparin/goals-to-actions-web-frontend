import { test as base, expect, type Page } from '@playwright/test'
import { instantAt } from './moments'
import { write } from './request'
import { seeder, type Seed } from './seed'

export { expect }

let made = 0

type Options = {
  /** The moment a test starts at, `YYYY-MM-DDTHH:mm` in the tests' zone: the user is made and
   * signed in then, so no test reads the real date. Change it with `test.use({ now })`. */
  now: string
  /** Off for tests of signing in: the user and its code are made, the code isn't spent. */
  startSignedIn: boolean
}

type Fixtures = {
  /** Sets the moment for the browser and the API at once. The API keeps that moment until the
   * next `at`; the browser's clock runs on from it, as a frozen one would stamp the queue's confirm
   * and an earlier read alike, and the read would settle a change it doesn't hold. A code-only
   * session ends 14 days after its last use, so move forward in steps. */
  at: (local: string) => Promise<void>
  /** A fresh user's one-time code. Every test has its own user, so none sees another's data. */
  user: { name: string; code: string }
  /** Signed in as `user` through the real local route; the page shares the cookie. */
  signedIn: void
  /** Adds the person's things through the real routes. */
  seed: Seed
}

export const test = base.extend<Options & Fixtures>({
  // A Wednesday.
  now: ['2026-12-16T09:00', { option: true }],
  startSignedIn: [true, { option: true }],
  at: async ({ page, now }, use) => {
    const at = async (local: string) => {
      const moment = instantAt(local)
      await page.clock.setSystemTime(moment)
      await page.context().setExtraHTTPHeaders({ 'X-E2E-Now': moment.toISOString() })
    }
    await at(now)
    await use(at)
  },
  user: async ({ page, at: _startsAt }, use, testInfo) => {
    made += 1
    const name = `e2e-${testInfo.workerIndex}-${made}-${Date.now().toString(36)}`
    const response = await write(page.request, 'post', '/api/e2e/users', { name })
    const { code } = (await response.json()) as { code: string }
    await use({ name, code })
  },
  signedIn: [
    async ({ page, user, startSignedIn }, use) => {
      if (startSignedIn) await write(page.request, 'post', '/api/sign-in/local', { code: user.code })
      await use()
    },
    { auto: true },
  ],
  seed: async ({ page }, use) => {
    await use(seeder(page.request))
  },
})

/** Waits until the app's opening reads have landed: what they bring (the start card, labels)
 * moves rows, and a tap before then can land where a row used to be. */
async function settled(page: Page) {
  await page.waitForLoadState('networkidle')
}

export async function openApp(page: Page) {
  await page.goto('/')
  await settled(page)
}

export async function reloadApp(page: Page) {
  await page.reload()
  await settled(page)
}
