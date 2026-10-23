// Browser tests of what a rep sees. They run against the local dev server with every Supabase
// request answered in the test (see e2e/fake-backend.ts), so they need no account and never touch
// the live backend.
import { existsSync, readdirSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// E2E_PORT lets two checkouts run their tests at once without one reusing the other's server.
const PORT = Number(process.env["E2E_PORT"] ?? 5318);

const cloud = process.env["CLAUDE_CODE_REMOTE"] === "true";
// A cloud session's container has no IPv6, where Vite listens by default. The browser still asks
// for `localhost`, the one address e2e/fake-backend.ts lets through, and finds it on 127.0.0.1.
const HOST = cloud ? "127.0.0.1" : "localhost";

// A Claude Code cloud session has Chromium installed under /opt/pw-browsers, but not the build
// this Playwright version wants, and can't download it (docs/agents/cloud-sessions.md). The newest
// one installed is used there instead; elsewhere Playwright picks its own.
function cloudChromium(): string | undefined {
  if (!cloud) return undefined;
  const dir = "/opt/pw-browsers";
  try {
    const newest = readdirSync(dir)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))[0];
    // Older builds unpack to chrome-linux, newer ones to chrome-linux64 (2026-10-23).
    return ["chrome-linux", "chrome-linux64"]
      .map((folder) => `${dir}/${newest}/${folder}/chrome`)
      .find((path) => existsSync(path));
  } catch {
    return undefined;
  }
}

const executablePath = cloudChromium();

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  // The first page of a cold dev server waits on Vite pre-bundling dependencies.
  expect: { timeout: 30_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 860 },
    ...(executablePath && { launchOptions: { executablePath } }),
  },
  webServer: {
    command: `vite dev --port ${PORT} --strictPort${cloud ? ` --host ${HOST}` : ""}`,
    url: `http://${HOST}:${PORT}`,
    reuseExistingServer: !process.env["CI"],
    timeout: 120_000,
  },
});
