// Browser tests of what a rep sees. They run against the local dev server with every Supabase
// request answered in the test (see e2e/fake-backend.ts), so they need no account and never touch
// the live backend.
import { defineConfig, devices } from "@playwright/test";

// E2E_PORT lets two checkouts run their tests at once without one reusing the other's server.
const PORT = Number(process.env["E2E_PORT"] ?? 5318);

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  // The first page of a cold dev server waits on Vite pre-bundling dependencies.
  expect: { timeout: 30_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 860 },
  },
  webServer: {
    command: `vite dev --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env["CI"],
    timeout: 120_000,
  },
});
