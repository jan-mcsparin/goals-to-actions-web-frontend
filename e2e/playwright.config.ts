import { defineConfig, devices } from '@playwright/test'

// End-to-end tests (ADR-015, spec 152): the built app in WebKit at an iPhone's size, against
// its own API on its own database. Never Jan's dev server (5173) or API (8000).
const APP = 'http://localhost:5174'
const API = 'http://localhost:8001'
const E2E_DATABASE = 'postgresql+psycopg://gta:gta@localhost:5432/gta_e2e'

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  use: {
    baseURL: APP,
    trace: 'retain-on-failure',
    timezoneId: 'America/Denver',
  },
  projects: [
    {
      name: 'webkit-iphone',
      use: { ...devices['iPhone 15'] },
      testIgnore: 'sign-in.spec.ts',
    },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 393, height: 659 } },
      testMatch: 'sign-in.spec.ts',
    },
  ],
  webServer: [
    {
      // A fresh e2e database every run, then the API with the test switch on.
      name: 'api',
      cwd: '../../api',
      command:
        '{ (bin/dbmate --e2e drop && bin/dbmate --e2e up) >/dev/null 2>&1 || ' +
        '{ echo "Couldn\'t re-make gta_e2e. Is Postgres up? (podman compose up -d in api/)" >&2; exit 1; }; } && ' +
        'uv run uvicorn app.main:app --port 8001',
      env: {
        E2E: '1',
        DATABASE_URL: E2E_DATABASE,
        APP_ORIGIN: APP,
        LOCAL_SIGN_IN_ORIGIN: APP,
      },
      url: `${API}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      name: 'app',
      cwd: '..',
      command: 'npx vite build --logLevel warn && npx vite preview --port 5174 --strictPort',
      env: { API_URL: API },
      url: APP,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
