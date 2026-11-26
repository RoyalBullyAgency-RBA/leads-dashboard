// @vitest-environment node
// Lints files in a temporary project with only this rule on.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, expect, test } from "vitest";
import { strictPlugin } from "./plugin.ts";

const root = mkdtempSync(join(tmpdir(), "checked-parameters-"));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});
writeFileSync(
  join(root, "tsconfig.json"),
  JSON.stringify({ compilerOptions: { strict: true, lib: ["ES2022"], noEmit: true } }),
);

let files = 0;
async function problems(code: string): Promise<string[]> {
  files += 1;
  const file = join(root, `probe${String(files)}.ts`);
  writeFileSync(file, code);
  const eslint = new ESLint({
    cwd: root,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.ts"],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: { project: "./tsconfig.json", tsconfigRootDir: root },
        },
        plugins: { strict: strictPlugin },
        rules: { "strict/checked-parameters": "error" },
      },
    ],
  });
  const [result] = await eslint.lintFiles([file]);
  return (result?.messages ?? []).map(({ message }) => message.split(",")[0] ?? message);
}

const lead = "type Lead = { id: string };\n";
const fromAny = "The caller passes `any` here";
const method = "The caller may pass a value this type doesn't allow";

test("a callback that types what arrives as `any`", async () => {
  expect(
    await problems(`${lead}export const ids = JSON.parse("[]").map((x: Lead) => x.id);`),
  ).toEqual([expect.stringContaining(fromAny)]);
});

test("a rest parameter of `any`", async () => {
  const code = `${lead}declare function on(listener: (...args: any[]) => void): void;
on((x: Lead) => x.id);`;
  expect(await problems(code)).toEqual([expect.stringContaining(fromAny)]);
});

test("a function or object method in a method's slot that takes less than it is passed", async () => {
  const code = `${lead}type Handler = { handle(x: unknown): void };
export const a: Handler = { handle: (x: Lead) => void x.id };
export const b: Handler = { handle(x: Lead) { void x.id; } };`;
  expect(await problems(code)).toEqual([
    expect.stringContaining(method),
    expect.stringContaining(method),
  ]);
});

test("what TypeScript checks: `unknown`, a wider type, a default, or no written type", async () => {
  const code = `${lead}type Handler = { handle(x: Lead): void };
export const a = JSON.parse("[]").map((x: unknown) => x);
export const b: Handler = { handle: (x: { id: string } | undefined) => void x };
export const c: (x?: number) => number = (x: number = 1) => x;
export const d = [1, 2].map((n) => n + 1);
export function e(x: Lead) { return x.id; }`;
  expect(await problems(code)).toEqual([]);
});
