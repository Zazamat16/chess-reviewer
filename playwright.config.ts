import { defineConfig, devices } from '@playwright/test'

// Serve the real build under a subpath, the way GitHub Pages does.
const url = 'http://localhost:4179/chess-reviewer/'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  reporter: 'list',
  use: { baseURL: url, trace: 'retain-on-failure' },
  webServer: {
    command: 'bun run build && bun run preview --base /chess-reviewer/ --port 4179 --strictPort',
    url,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'], colorScheme: 'dark' } },
    { name: 'iphone-se', use: { ...devices['iPhone SE (3rd gen)'], colorScheme: 'light' } },
  ],
})
