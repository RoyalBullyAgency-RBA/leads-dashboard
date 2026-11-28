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
    "scripts/**/*.{mjs,ts}",
    "e2e/**/*.ts",
    "strict/**/*.{ts,js}",
    "drizzle/**/*.ts",
    "supabase/functions/**/*.ts",
    "*.{ts,js}",
  ],
  ignore: generatedFiles,
  // knip reads Deno's `npm:` imports as a package named npm. deno check resolves them.
  ignoreDependencies: ["npm"],
  // The relay tests run relay/index.php under the system's PHP, which no npm package provides.
  ignoreBinaries: ["php"],
};
export default config;
