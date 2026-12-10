# Spec: End-to-end tests with Playwright

Status: approved 2026-12-09, open questions settled with Jan as recommended. Issue: [#152](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/152). Why: [ADR-015](../../docs/adr/0015-scripted-end-to-end-checks.md). Needs the API's [`e2e-clock`](../../api/specs/e2e-clock.md) (API [#97](https://github.com/jan-mcsparin/goals-to-actions-api/issues/97)) first.

## Objective

The checks in `../docs/checks/` are run today by an agent in Chrome: tens of thousands of tokens a run, read loosely, in the wrong browser, and only on the day a check needs. This puts the core flows in Playwright tests that run the built app in WebKit at an iPhone's size, against the real API, on any date a test chooses, the same way every time. `npm run e2e` runs them before a deploy; CI comes after.

Success: the core loop is proven by `npm run e2e` in a few minutes, a failure shows exactly what broke (a trace), and agent runs are only needed for looks and exploring.

## Tech stack

- `@playwright/test`, newest at the time (approved), and its WebKit and Chromium browsers (`npx playwright install webkit chromium`).
- The built app from `vite build` served by `vite preview`, so the service worker and the stored plan are the real ones. `preview` proxies `/api` as `dev` does (`server.proxy`).
- The API on the e2e database with `E2E=1` and local sign-in on (api spec `e2e-clock`).

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use --silent    # Node 24, as for the unit tests
npm run e2e                 # build, start the API and preview on their own ports, run every test
npm run e2e -- --ui         # Playwright's UI, to watch and step through
npm run e2e -- e2e/today.spec.ts -g "check off"   # one file or test
npx playwright show-report  # the last run's report and traces
```

Before a run, Postgres is up (`podman compose up -d` in `api/`). The test command starts and stops its own API (port 8001) and preview (5174); it never touches the dev server (5173) or API (8000) Jan runs, and refuses to reuse whatever is on its ports.

## Project structure

```
e2e/
  playwright.config.ts   projects: webkit-iphone (iPhone 15, America/Denver) for everything; chromium for the passkey tests
  (no global setup)      the API's webServer command re-makes the e2e database (bin/dbmate --e2e drop, up) before it starts
  fixtures.ts            test.extend: user, signedIn, at, seed
  seed.ts                small typed helpers over the real routes: aspiration, goal, item, task
  today.spec.ts          one file per area, named like docs/checks
  week.spec.ts
  later-weeks.spec.ts
  offline.spec.ts
  needs-time.spec.ts
  sign-in.spec.ts        chromium: the passkey screens, with a virtual authenticator
```

`e2e/` is outside `src/`, so Vitest and the app build never see it. `tsconfig` gets an `e2e` project; oxlint covers it.

## How a test reads

```ts
import { expect, test } from './fixtures'

// LATER-23 Re-plan the rest of this week
test('re-plan moves the rest of the week onto the days left', async ({ page, at, seed }) => {
  await at('2026-12-10T09:00')                 // Thursday morning, in the user's zone
  await seed.goal({ label: 'Get strong', target: { sessions: 3, unit: 'lifting sessions' } })

  await page.goto('/week')
  await page.getByRole('button', { name: 'Re-plan the rest of this week' }).click()

  await expect(page.getByRole('status')).toHaveText(/moved/)
  await expect(page.getByRole('listitem', { name: /Friday/ })).toContainText('Lifting session')
})
```

- **Fixtures.** Every test gets a fresh user, `e2e-<worker>-<n>`, made with `POST /api/e2e/users` and signed in with `POST /api/sign-in/local` through `page.request`, which shares the page's cookies. No test sees another's data, so tests run in parallel.
- **`now`**, a test option (`test.use({ now: '2026-12-20T10:00' })`, default Wednesday 16 Dec 2026 09:00), is the moment a test starts at: the user is made and signed in then, so no test reads the real date, and a code-only session's 14 days run from it.
- **`at(moment)`** sets the browser's clock (`page.clock`) and the `X-E2E-Now` header on every request (`context.setExtraHTTPHeaders`) to the same moment. Time doesn't run between steps unless a test moves it with `at` again, so both sides always agree. Moments are local to the test's zone.
- **`seed`** writes through the same routes the app calls, with ids made in the test and the generated types from `src/api/openapi.ts`. Nothing reaches into the database.
- **Locators** by role and visible name, as the unit tests do (#122). No CSS selectors or test ids unless nothing else names the element.
- **Assertions** wait (`expect(locator)`), never `waitForTimeout`.

## What's ported first

About 20 checks, the core loop, chosen because a regression there makes a day unusable:

- Today: TODAY-02, 05, 10, 11, 12, 13a, 13b, 15.
- Week: WEEK-03, 05, 07.
- Later weeks: LATER-18, 20, 23, 24, 25.
- Offline: OFF-01, 02, 05, 06.
- Needs time: TIME-05, 07, 14 (rollover and lapse, Still matter?, Today follows the date).
- Sign-in on Chromium: SIGN-03, 05.

The rest are ported in later batches, area by area. Each ported check in `docs/checks/` gets **Scripted:** and the test's file and name under its heading; the README says what that means and how to run them.

## Testing strategy

- Unit and component tests (Vitest, the mock API) stay the main suite, run on every change.
- End-to-end tests cover what only the whole stack shows: the API's planning, the queue and stored week, service worker, dates. They don't re-test every wording; a screen's copy is the component tests' job.
- A test failing once in ten is fixed or removed, never retried into passing. `retries: 0` locally; traces kept on failure.
- The harness itself is proven by the first three tests (one plain, one with `at`, one offline) before the batch is ported.

## Boundaries

- **Always:** a fresh user per test; dates through `at`; role and name locators; Node 24 before running; run the unit tests, lint and build too before saying work is done.
- **Ask first:** another dependency (a Playwright plugin, a reporter); CI; a test against the hosted app; a change to app code only to make a test easier.
- **Never:** run against the dev database or Jan's account; start or stop Jan's dev server or API; `waitForTimeout` or retries to hide a flaky test; delete or weaken a check because a test can't express it (it stays a check for an agent).

## Success criteria

- [ ] `npm run e2e` on a machine with Postgres up builds, starts both servers, runs the tests in WebKit and Chromium, and stops the servers, green.
- [ ] Any test runs alone and in any order; the whole run takes under 5 minutes.
- [ ] The ~20 checks above are scripted and marked in `docs/checks/`.
- [ ] A test pinned to a Sunday evening and one to a Monday pass on any real day.
- [ ] Unit tests, oxlint and the build still pass; `docs/checks/README.md` and this repo's README say how to run the tests.

## Decisions

Settled with Jan, 2026-12-09, as recommended.

1. **Device:** Playwright's `iPhone 15` profile (393 × 659), since it sets WebKit's mobile flags too; the checks' 390 × 844 stays for agent runs.
2. **CI:** later, its own issue, once the suite has been stable locally for a week.
3. **A smoke run against the hosted app** (sign in, Today opens, check off and undo): later, with the deploy work, since it needs a test account there.
4. **Offline in WebKit:** `context.setOffline` is tried in the first three tests; if WebKit's service worker misbehaves under it, OFF-01 runs on Chromium and the spec says so.
