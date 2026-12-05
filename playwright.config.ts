import { defineConfig, devices } from '@playwright/test'
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  workers: 2,
  timeout: 30_000,
  expect: { timeout: 6000 },
  reporter: [
    ['list'],
    ['json', { outputFile: 'output/playwright-results.json' }],
  ],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4178',
    locale: 'en-US',
    headless: true,
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    },
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  webServer: [
    {
      command: 'node tests/static-server.mjs',
      url: 'http://127.0.0.1:4178/',
      reuseExistingServer: false,
      timeout: 20000,
    },
    {
      command: 'npm run dev -- --port 4177 --strictPort',
      url: 'http://127.0.0.1:4177/',
      reuseExistingServer: false,
      timeout: 20000,
    },
  ],
})
