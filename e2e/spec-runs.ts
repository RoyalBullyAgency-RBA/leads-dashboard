// The specs `npm run check` runs and how often, passed to Playwright's config in one variable so
// they share one dev server and one run: those without a pass once, and those the branch added
// or edited 3 times, as Playwright's --repeat-each=3 would.
import { basename } from "node:path";
import type { Project } from "@playwright/test";
import { z } from "zod";

export const specRunsVariable = "E2E_SPEC_RUNS";
export const repeats = 3;

/** Spec paths from the repo's root, such as e2e/leads.spec.ts. */
const specRuns = z.object({ once: z.array(z.string()), repeated: z.array(z.string()) });
export type SpecRuns = z.infer<typeof specRuns>;

function parse(text: string): SpecRuns {
  const parsed = specRuns.safeParse(JSON.parse(text));
  if (parsed.success) return parsed.data;
  throw new Error(`${specRunsVariable} must be {"once": [...], "repeated": [...]}, not ${text}`);
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const matching = (specs: string[]) =>
  specs.map((spec) => new RegExp(`[\\\\/]${escaped(basename(spec))}$`, "u"));

/** The projects that run `specRunsVariable`'s specs, or undefined to run every spec once. */
export function specProjects(text: string | undefined): Project[] | undefined {
  if (text === undefined || text === "") return undefined;
  const { once, repeated } = parse(text);
  return [
    ...(once.length === 0 ? [] : [{ name: "once", testMatch: matching(once) }]),
    ...(repeated.length === 0
      ? []
      : [{ name: `${String(repeats)} times`, testMatch: matching(repeated), repeatEach: repeats }]),
  ];
}
