import { defineConfig, devices } from "@playwright/test";
import { fakeProjectEnv } from "./e2e/fake-project.ts";
import { appPort } from "./e2e/port.ts";
import { specProjects } from "./e2e/spec-projects.ts";
import { specRunsVariable } from "./e2e/spec-runs.ts";

const PORT = appPort();
const projects = specProjects(process.env[specRunsVariable]);

export default defineConfig({
  testDir: "./e2e",
  ...(projects === undefined ? {} : { projects }),
  outputDir: "./test-results",
  globalSetup: "./e2e/warm-up.ts",
  // The first page of a cold dev server waits on Vite pre-bundling dependencies.
  expect: { timeout: 30_000 },
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 860 },
    // The tests' dates are written in UTC, as GitHub's runners have it; this PC is in Manila.
    timezoneId: "UTC",
  },
  webServer: {
    command: `vite dev --port ${String(PORT)} --strictPort`,
    url: `http://localhost:${String(PORT)}`,
    env: fakeProjectEnv,
    reuseExistingServer: (process.env["CI"] ?? "") === "",
    // A cold start has taken over 2 minutes on a busy machine.
    timeout: 300_000,
  },
});
