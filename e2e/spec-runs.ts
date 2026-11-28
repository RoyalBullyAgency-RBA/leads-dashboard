// The specs `npm run check` runs and how often, passed to Playwright's config in one variable so
// they share one dev server and one run: those without a pass once, and those the branch added
// or edited 3 times, as Playwright's --repeat-each=3 would. The config reads it in
// e2e/spec-projects.ts.

export const specRunsVariable = "E2E_SPEC_RUNS";
export const repeats = 3;

/** Spec paths from the repo's root, such as e2e/leads.spec.ts. */
export type SpecRuns = { once: string[]; repeated: string[] };
