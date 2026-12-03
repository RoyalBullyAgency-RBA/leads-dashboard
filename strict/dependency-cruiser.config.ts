// Which file may import which. strict/dependency-cruiser.ts runs it on the whole repo.
import type { IConfiguration, IRegularForbiddenRuleType } from "dependency-cruiser";
import { generatedFiles } from "./generated.ts";

/** A generated file's imports are its tool's, so only no-circular checks them. */
const generated = generatedFiles.map((file) => `^${file.replaceAll(".", "[.]")}$`);
const tests = ["[.](test|spec)[.]tsx?$", "^src/test/", "^e2e/"];
/** What the browser and the server run: the app and the edge functions, not their tests. */
const production = { path: "^(src|supabase/functions)/", pathNot: tests };

type Rule = Omit<IRegularForbiddenRuleType, "severity"> & {
  name: string;
  /** It also checks the imports of generated files. */
  fromGenerated?: true;
};

const router = "^src/router[.]tsx$";
const routeTree = "^src/routeTree[.]gen[.]ts$";
const cycle = {
  name: "no-circular",
  comment:
    "TanStack Start's route tree always imports the router's type back, so the two imports between them alone may cycle.",
  // Any other import that closes a cycle fails, a generated file's too, so a self-import or a longer cycle does.
  fromGenerated: true,
} as const;

const rules: Rule[] = [
  { ...cycle, from: { pathNot: [router, routeTree] }, to: { circular: true } },
  { ...cycle, from: { path: router }, to: { circular: true, pathNot: routeTree } },
  { ...cycle, from: { path: routeTree }, to: { circular: true, pathNot: router } },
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

const forbidden = rules.map(({ from, fromGenerated, ...rule }): IRegularForbiddenRuleType => ({
  severity: "error",
  ...rule,
  from: fromGenerated ? from : { ...from, pathNot: [...list(from.pathNot), ...generated] },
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
