# goals-to-actions-web-frontend

Front end for Goals to Actions: a React + Vite + TypeScript installable PWA. Product docs live in the parent repo (`../docs/`); see `CLAUDE.md` for structure and rules.

## Install

```bash
nvm use        # Node version from .nvmrc
npm install
```

## Develop

```bash
npm run dev    # local dev server
npm run lint   # oxlint; warnings fail too
```

To try it on an iPhone, run `npm run dev -- --host` and open the network URL on the same Wi-Fi.

## Run against a local API

The app runs on the API: `npm run dev` and every build talk to it. The mock data is for the click-through (`npm run dev:mock`, no API needed) and for the tests, which always run on it. The API repo sits beside this one (`../api`); its README says how to start its database.

```bash
# in ../api
uv run uvicorn app.main:app --reload   # http://localhost:8000

# here
npm run dev                            # add -- --host for the phone
```

The dev server passes `/api` on to the API, path unchanged, so the phone reaches it through the same address as the app. Set `API_URL` to point it somewhere other than `http://localhost:8000`.

### Trying it on your phone

Over Wi-Fi the phone opens the laptop at its `.local` name over plain http, where passkeys can't work, so it signs in with a one-time code alone (ADR-014):

1. Start the API with local sign-in on (`../api` README, "Try it on your phone"), and the dev server with `npm run dev -- --host`.
2. On the phone, open `http://<LocalHostName>.local:5173` (`scutil --get LocalHostName` on the Mac says the name).
3. **New device? Use a one-time code**, a code from `uv run python -m app.sign_in.command code founder` in `../api`, Continue: straight into the app, signed in for 14 days from last use.

With local sign-in off, the code step says this browser can't use a passkey, and the code isn't spent. No install or offline open this way: the service worker also needs HTTPS.

### Signing in without a person (agents and tests)

Signed in, the app needs a passkey, and a browser driven by an agent has no Touch ID. `tools/soft-passkey.js` is a software passkey for that: run it in the page, and `navigator.credentials` in that tab answers with a key made in the browser. Everything else is the real sign-in, checked by the API's WebAuthn library. It runs only on `http://localhost`, isn't part of the build, and holds no secret: adding its passkey still needs a one-time code.

1. With the API and `npm run dev` running, open `http://localhost:5173`. Signed out, the sign-in page shows as soon as a screen on the API gets a 401, which Today does on opening.
2. Run the script in the page. With the Chrome DevTools MCP, that's `evaluate_script` with `sourcePath` set to this file and `format: "script"`. Do it again after each reload, before signing in.
3. The first time in that browser, make a code (in `../api`: `uv run python -m app.sign_in.command code founder`, or another user's name or id). Then **New device? Use a one-time code**, the code, Continue, and **Add passkey**.
4. After that, **Sign in with Face ID** signs in with the kept key. `window.softPasskey.forget()` removes it.

After each API change, regenerate the types from the API's committed schema and commit the result:

```bash
npm run api:types   # ../api/openapi.json → src/api/openapi.ts
```

The generator runs from `tools/api-types/`, with its own TypeScript 5.9: openapi-typescript needs TypeScript's JS API, which TypeScript 7.0 doesn't ship.

## Build

```bash
npm run build    # type-check and build into dist/ (includes the service worker)
npm run preview  # serve the production build locally
```

## Test

```bash
npm test         # Vitest, single run
npm run test:watch
```

GitHub runs the lint, the build and these tests on every pull request and on `main` (`.github/workflows/checks.yml`). It doesn't run the end-to-end tests.

### End-to-end tests

Playwright runs the built app against the real API (ADR-015, spec 152): WebKit at iPhone 15 size, and Chromium for the passkey screens. Postgres must be up (`podman compose up -d` in `../api`); everything else starts and stops on its own.

```bash
npm run e2e                                    # re-make gta_e2e, start the API (8001) and the app (5174), run every test
npm run e2e -- e2e/today.spec.ts -g "swap"     # one file or test
npm run e2e -- --ui                            # watch and step through
npx playwright show-report                     # the last run's report; a failure keeps its trace
```

It never touches the dev server (5173), the API on 8000 or the dev database. Each test makes its own user and starts at a set moment (`now`, Wednesday 16 Dec 2026 at 9 a.m. unless it says otherwise), which the browser's clock and the API (`X-E2E-Now`) share; `at()` moves it. `seed` adds things through the real routes. A ported check is marked **Scripted:** in `../docs/checks/`.
