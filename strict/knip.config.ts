// What knip starts from: each file a tool or a person runs. Only generated files are ignored.
import type { KnipConfig } from "knip";
import { generatedFiles } from "./generated.ts";

const config: KnipConfig = {
  entry: [
    // The app: TanStack Start's entries, and the routes its generated route tree imports.
    "src/router.tsx",
    "src/start.ts",
    "src/server.ts",
    "src/routes/**/*.tsx",
    // Run with node, by package.json or by hand.
    "scripts/*.mjs",
    "scripts/proof.ts",
    "strict/{lint,prune,check,check-all,run}.ts",
    "strict/*.config.ts",
    // The test runners' reporters, named on their command lines.
    "vitest.every-test-runs.ts",
    "vitest.every-test-runs.runner.ts",
    "playwright.every-test-runs.ts",
    // Supabase deploys each function from its index.ts.
    "supabase/functions/*/index.ts",
  ],
  project: [
    "src/**/*.{ts,tsx}",
    // knip's Tailwind plugin reads each @import in the app's CSS as a package it uses.
    "src/**/*.css",
    "scripts/**/*.{mjs,ts}",
    "e2e/**/*.ts",
    "strict/**/*.{ts,js}",
    "drizzle/**/*.ts",
    "supabase/functions/**/*.ts",
    "*.{ts,js}",
  ],
  ignore: generatedFiles,
  // knip reads Deno's `npm:` imports as a package named npm. deno check resolves them.
  // drizzle-orm and postgres: Lovable added them with drizzle-kit and drizzle.config.ts for its own
  // migration tooling, which runs drizzle-kit outside the repo against LOVABLE_DB_MIGRATION_URL.
  ignoreDependencies: ["npm", "drizzle-orm", "postgres"],
  // src/test/callsling-relay.test.ts spawns the system PHP to run the relay. No npm package provides it.
  ignoreBinaries: ["php"],
};
export default config;
