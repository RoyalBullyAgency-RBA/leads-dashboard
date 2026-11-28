// Playwright's projects for the specs `npm run check` names in e2e/spec-runs.ts's variable.
import { basename } from "node:path";
import type { Project } from "@playwright/test";
import { z } from "zod";
import { type SpecRuns, repeats, specRunsVariable } from "./spec-runs.ts";

const specRuns: z.ZodType<SpecRuns> = z.object({
  once: z.array(z.string()),
  repeated: z.array(z.string()),
});

function parse(text: string): SpecRuns {
  const parsed = specRuns.safeParse(JSON.parse(text));
  if (parsed.success) return parsed.data;
  throw new Error(`${specRunsVariable} must be {"once": [...], "repeated": [...]}, not ${text}`);
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const matching = (specs: string[]) =>
  specs.map((spec) => new RegExp(`[\\\\/]${escaped(basename(spec))}$`, "u"));

/** The projects that run the variable's specs, or undefined to run every spec once. */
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
