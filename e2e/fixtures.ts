import { test as base, expect, type APIRequestContext } from '@playwright/test'

export { expect }

// The origin the API accepts writes from (LOCAL_SIGN_IN_ORIGIN in the config).
const ORIGIN = 'http://localhost:5174'
let made = 0

type Fixtures = {
  /** A fresh user's one-time code. Every test has its own user, so none sees another's data. */
  user: { name: string; code: string }
  /** Signed in as `user` through the real local route; the page shares the cookie. */
  signedIn: void
}

export async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const response = await request[method](path, { data, headers: { Origin: ORIGIN } })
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
})
