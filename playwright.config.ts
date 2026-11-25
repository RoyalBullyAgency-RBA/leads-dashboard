import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// E2E_PORT lets two checkouts run their tests at once without one reusing the other's server.
const PORT = Number(process.env["E2E_PORT"] ?? 5318);

const everyTestRuns = path.join(import.meta.dirname, "playwright.every-test-runs.ts");

// `--reporter` replaces the reporters below, but not this one.
if (process.argv.some((arg) => arg.startsWith("--reporter"))) {
  process.env["PW_TEST_REPORTER"] = everyTestRuns;
}

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  forbidOnly: true,
  reporter: [[process.env["CI"] === undefined ? "list" : "dot"], [everyTestRuns]],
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
