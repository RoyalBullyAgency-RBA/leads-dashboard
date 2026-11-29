// Which file may import which. strict/dependency-cruiser.ts runs it on the whole repo.
import type { IConfiguration, IRegularForbiddenRuleType } from "dependency-cruiser";
import { generatedFiles } from "./generated.ts";

/** A generated file's imports are its tool's; a cycle through one is reported from the others. */
const generated = generatedFiles.map((file) => `^${file.replaceAll(".", "[.]")}$`);
const tests = ["[.](test|spec)[.]tsx?$", "^src/test/", "^e2e/"];
/** What the browser and the server run: the app and the edge functions, not their tests. */
const production = { path: "^(src|supabase/functions)/", pathNot: tests };

type Rule = Omit<IRegularForbiddenRuleType, "severity"> & { name: string };

const rules: Rule[] = [
  {
    name: "no-circular",
    comment: "Modules that load each other at run time.",
    from: {},
    to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
  },
  {
    name: "no-circular-types",
    comment:
      "Modules whose types import each other. TanStack Start always writes routeTree.gen.ts with a type import of getRouter from the router, which builds from its routeTree, so a type cycle through a generated file is its tool's.",
    from: {},
    to: {
      circular: true,
      via: { dependencyTypes: ["type-only"] },
      viaOnly: { pathNot: generated.join("|") },
    },
  },
  { name: "no-unresolved", from: {}, to: { couldNotResolve: true } },
  {
    name: "no-orphans",
    comment: "Nothing imports it, and no tool loads it.",
    from: {
      orphan: true,
      pathNot: [
        // Config files, tests and declarations, which their tools find by name.
        "^[^/]+[.](ts|js|mjs|cjs)$",
        "[.]d[.]ts$",
        ...tests,
        // Run with node, deno or Supabase.
        "^scripts/[^/]+[.]mjs$",
        "^scripts/proof[.]ts$",
        "^strict/[^/]+[.]ts$",
        "^supabase/functions/[^/]+/index[.]ts$",
        // drizzle.config.ts names it.
        "^drizzle/schema[.]ts$",
      ],
    },
    to: {},
  },
  {
    name: "src-not-node",
    comment: "The app also runs in the browser, which has none of Node's modules.",
    from: production,
    to: { dependencyTypes: ["core"] },
  },
  {
    name: "src-not-server-only",
    comment: "A .server file holds secrets. Load it with import() inside a server handler.",
    from: { path: "^src/", pathNot: ["[.]server[.]tsx?$", ...tests] },
    to: { path: "[.]server[.]tsx?$", dependencyTypesNot: ["dynamic-import"] },
  },
  {
    name: "src-not-tooling",
    from: production,
    to: { path: ["^(scripts|e2e|strict|drizzle|generated)/", "^[^/]+[.](ts|js|mjs|cjs|json)$"] },
  },
  {
    name: "functions-only-functions",
    comment: "Supabase deploys supabase/functions alone. Deno fetches the npm: packages.",
    from: { path: "^supabase/functions/" },
    to: { pathNot: ["^supabase/functions/", "^node_modules/"] },
  },
  { name: "not-to-test", from: production, to: { path: tests } },
  { name: "not-to-scratch", from: {}, to: { path: "^[.]scratch/" } },
  {
    name: "no-dev-dependency-in-production",
    comment: "The app's packages belong in dependencies. Deno fetches the functions' own.",
    from: { path: "^src/", pathNot: tests },
    to: {
      dependencyTypes: ["npm-dev", "npm-no-pkg", "npm-unknown"],
      dependencyTypesNot: ["type-only"],
    },
  },
];

const list = (value: string | string[] | undefined) => (value === undefined ? [] : [value].flat());

const forbidden = rules.map(({ from, ...rule }): IRegularForbiddenRuleType => ({
  severity: "error",
  ...rule,
  from: { ...from, pathNot: [...list(from.pathNot), ...generated] },
}));

const config: IConfiguration = {
  forbidden,
  options: {
    // Not exclude: that would drop every import of .scratch with it, so not-to-scratch could never fail.
    doNotFollow: { path: ["node_modules", "^[.]scratch/"] },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "strict/tsconfig.dependency-cruiser.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
    },
  },
};
export default config;
