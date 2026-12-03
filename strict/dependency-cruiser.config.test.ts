// @vitest-environment node
// The rules themselves, run by dependency-cruiser on a small repo.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { cruise } from "dependency-cruiser";
import { afterAll, expect, test } from "vitest";
import config from "./dependency-cruiser.config.ts";

const root = mkdtempSync(join(tmpdir(), "strict-cruise-rules-"));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(files: Record<string, string>): void {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
}

async function violated(paths: string[]): Promise<string[]> {
  // All the options but the repo's tsconfig, whose paths don't apply here.
  const { doNotFollow, exclude, tsPreCompilationDeps, enhancedResolveOptions } =
    config.options ?? {};
  const options = { doNotFollow, exclude, tsPreCompilationDeps, enhancedResolveOptions };
  const { output } = await cruise(paths, {
    ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)),
    baseDir: root,
    ruleSet: { forbidden: config.forbidden ?? [] },
    validate: true,
  });
  if (typeof output === "string") throw new Error(output);
  return output.summary.violations.map(({ from, rule }) => `${from} ${rule.name}`);
}

test("an import of .scratch fails, from the app and from a script", async () => {
  write({
    ".scratch/notes.ts": "export const notes = 1;\n",
    "src/a.ts": 'import { notes } from "../.scratch/notes";\nexport const a = notes;\n',
    "src/b.ts": 'import { a } from "./a";\nexport const b = a;\n',
    "scripts/run.mjs": 'import { notes } from "../.scratch/notes.ts";\nconsole.log(notes);\n',
  });
  const found = await violated(["src", "scripts"]);
  expect(found).toContain("src/a.ts not-to-scratch");
  expect(found).toContain("scripts/run.mjs not-to-scratch");
});

test("a cycle between handwritten files fails, at run time or in types alone", async () => {
  write({
    "src/cycle/value-a.ts": 'import { b } from "./value-b";\nexport const a = () => b;\n',
    "src/cycle/value-b.ts": 'import { a } from "./value-a";\nexport const b = () => a;\n',
    "src/cycle/type-a.ts": 'import type { B } from "./type-b";\nexport type A = { b: B };\n',
    "src/cycle/type-b.ts": 'import type { A } from "./type-a";\nexport type B = { a: A };\n',
  });
  const found = await violated(["src/cycle"]);
  expect(found).toContain("src/cycle/value-a.ts no-circular");
  expect(found).toContain("src/cycle/type-a.ts no-circular");
});

// TanStack Start's route tree always imports the router's type back, and no setting turns it off,
// so no-circular lets the imports between src/router.tsx and src/routeTree.gen.ts alone cycle. A rule
// that let type cycles through generated files pass would also let a handwritten route's type
// import of the router through.
test("a handwritten type import of the router back through the route tree fails", async () => {
  write({
    "src/router.tsx":
      'import { routeTree } from "./routeTree.gen";\nexport const getRouter = () => routeTree;\n',
    "src/routeTree.gen.ts":
      'import { page } from "./routes/page";\nexport const routeTree = { page };\n',
    "src/routes/page.tsx":
      'import type { getRouter } from "../router";\nexport type Router = ReturnType<typeof getRouter>;\nexport const page = 1;\n',
  });
  const found = await violated(["src/router.tsx", "src/routeTree.gen.ts", "src/routes/page.tsx"]);
  expect(found.some((line) => line.endsWith(" no-circular"))).toBe(true);
});

test("the route tree's type import of the router back passes", async () => {
  write({
    "src/router.tsx":
      'import { routeTree } from "./routeTree.gen";\nexport const getRouter = () => routeTree;\n',
    "src/routeTree.gen.ts":
      'import type { getRouter } from "./router";\nexport const routeTree = {};\nexport type Router = ReturnType<typeof getRouter>;\n',
  });
  expect(await violated(["src/router.tsx", "src/routeTree.gen.ts"])).toEqual([]);
});

test("a run-time cycle through a generated file fails", async () => {
  write({
    "src/integrations/supabase/client.ts":
      'import { url } from "../../config";\nexport const client = url;\n',
    "src/config.ts":
      'import { client } from "./integrations/supabase/client";\nexport const url = "";\nexport const both = () => client;\n',
  });
  expect(await violated(["src/config.ts", "src/integrations/supabase/client.ts"])).toContain(
    "src/config.ts no-circular",
  );
});

test("a self-import of the router fails", async () => {
  write({
    "src/router.tsx":
      'import { getRouter as readRouter } from "./router";\nexport const getRouter = () => readRouter();\n',
  });
  expect(await violated(["src/router.tsx"])).toContain("src/router.tsx no-circular");
});

test("a longer cycle through generated files fails even when the router pair also cycles", async () => {
  write({
    "src/router.tsx":
      'import { routeTree } from "./routeTree.gen";\nexport const getRouter = () => routeTree;\n',
    "src/routeTree.gen.ts":
      'import type { getRouter } from "./router";\nimport { client } from "./integrations/supabase/client";\nexport const routeTree = { client };\nexport type Router = ReturnType<typeof getRouter>;\n',
    "src/integrations/supabase/client.ts":
      'import type { getRouter } from "../../router";\nexport const client = 1;\nexport type Router = ReturnType<typeof getRouter>;\n',
  });
  const found = await violated([
    "src/router.tsx",
    "src/routeTree.gen.ts",
    "src/integrations/supabase/client.ts",
  ]);
  expect(found).toEqual(["src/integrations/supabase/client.ts no-circular"]);
});
