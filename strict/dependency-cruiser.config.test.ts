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
