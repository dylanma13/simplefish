import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  use: {
    baseURL: process.env.KNIGHTWISE_TEST_URL || 'http://127.0.0.1:8080',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
})
