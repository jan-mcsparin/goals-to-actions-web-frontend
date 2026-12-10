import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test'
import { instantAt, ZONE } from './moments'
import { seeder, type Seed } from './seed'

export { expect }

// The origin the API accepts writes from (LOCAL_SIGN_IN_ORIGIN in the config).
const ORIGIN = 'http://localhost:5174'
let made = 0

type Fixtures = {
  /** A fresh user's one-time code. Every test has its own user, so none sees another's data. */
  user: { name: string; code: string }
  /** Signed in as `user` through the real local route; the page shares the cookie. */
  signedIn: void
  /** Sets the moment, `YYYY-MM-DDTHH:mm` in the tests' zone, for the browser and the API at
   * once. Time stands still until the next `at`. */
  at: (local: string) => Promise<void>
  /** Adds the person's things through the real routes. */
  seed: Seed
}

export async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const response = await request[method](path, { data, headers: { Origin: ORIGIN, 'X-Time-Zone': ZONE } })
  if (!response.ok()) {
    throw new Error(`${method.toUpperCase()} ${path}: ${response.status()} ${await response.text()}`)
  }
  return response
}

export const test = base.extend<Fixtures>({
  user: async ({ page }, use, testInfo) => {
    made += 1
    const name = `e2e-${testInfo.workerIndex}-${made}-${Date.now().toString(36)}`
    const response = await write(page.request, 'post', '/api/e2e/users', { name })
    const { code } = (await response.json()) as { code: string }
    await use({ name, code })
  },
  signedIn: [
    async ({ page, user }, use) => {
      await write(page.request, 'post', '/api/sign-in/local', { code: user.code })
      await use()
    },
    { auto: true },
  ],
  at: async ({ page }, use) => {
    await use(async (local) => {
      const moment = instantAt(local)
      await page.clock.setFixedTime(moment)
      await page.context().setExtraHTTPHeaders({ 'X-E2E-Now': moment.toISOString() })
    })
  },
  seed: async ({ page }, use) => {
    await use(seeder(page.request))
  },
})

/** Opens the app and waits until its opening reads have landed: what they bring (the start
 * card, labels) moves rows, and a tap before then can land where a row used to be. */
export async function openApp(page: Page) {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
}
