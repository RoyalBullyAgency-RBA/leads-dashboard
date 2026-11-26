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

test("a callback that types what arrives with `any` inside it", async () => {
  const code = `${lead}declare const rows: Promise<{ data: any[] | null }>;
declare function each(f: (x: [any, string]) => void): void;
declare function pick(f: (x: { id: string } | { lead: any }) => void): void;
declare function make(f: (x: { get(): any }) => void): void;
declare function deep(f: (x: { a: { b: { c: any } } }) => void): void;
export const a = rows.then(({ data }: { data: Lead[] | null }) => data?.[0]?.id);
each((x: [Lead, string]) => x[0].id);
pick((x: { id: string } | { lead: Lead }) => x);
make((x: { get(): Lead }) => x.get().id);
deep((x: { a: { b: { c: Lead } } }) => x.a.b.c.id);`;
  expect(await problems(code)).toEqual([
    expect.stringContaining(fromAny),
    expect.stringContaining(fromAny),
    expect.stringContaining(fromAny),
    expect.stringContaining(fromAny),
    expect.stringContaining(fromAny),
  ]);
});

test("a function passed by name whose parameter types what arrives as `any`", async () => {
  const code = `${lead}declare const rows: Promise<{ data: any[] | null }>;
const handle = ({ data }: { data: Lead[] | null }) => data?.[0]?.id;
function first(result: { data: Lead[] | null }) { return result.data?.[0]?.id; }
export const a = rows.then(handle);
export const b = rows.then(first);`;
  expect(await problems(code)).toEqual([
    expect.stringContaining(fromAny),
    expect.stringContaining(fromAny),
  ]);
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
export function e(x: Lead) { return x.id; }
type Big = { id: string; meta: any };
declare const bigs: Big[];
const keep = (big: Big | undefined) => big?.id;
export const f = bigs.map(keep);
export const g = bigs.map((big: Big) => big.id);
const loose = (value: unknown) => value;
export const h = JSON.parse("[]").map(loose);
declare function log(listener: (...args: any[]) => void): void;
log((...args: unknown[]) => args);`;
  expect(await problems(code)).toEqual([]);
});
