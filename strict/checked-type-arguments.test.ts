// @vitest-environment node
// Lints files in a temporary project with only this rule on.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, expect, test } from "vitest";
import { strictPlugin } from "./plugin.ts";

const root = mkdtempSync(join(tmpdir(), "checked-type-arguments-"));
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
        rules: { "strict/checked-type-arguments": "error" },
      },
    ],
  });
  const [result] = await eslint.lintFiles([file]);
  return (result?.messages ?? []).map(({ message }) => message.split(",")[0] ?? message);
}

const lead = "type Lead = { id: string };\n";
const written = "No argument fixes this type parameter";
const annotated = "No argument fixes the type this parameter has";

test("a type argument that no argument fixes", async () => {
  const code = `${lead}declare function invoke<T = any>(name: string): Promise<{ data: T }>;
declare function get<A, B = A>(key: string[]): B | undefined;
declare class Builder<Row> { single<One = Row>(): Promise<One>; select<Q extends string, R = Q>(q: Q): R[] }
declare const builder: Builder<any>;
export const a = invoke<Lead>("lead");
export const b = get<Lead>(["lead"]);
export const c = builder.single<Lead>();
export const d = builder.select<"*", Lead>("*");
export const e = new (class Box<T> { constructor(name: string) { void name; } value?: T })<Lead>("x");`;
  expect(await problems(code)).toEqual([
    expect.stringContaining(written),
    expect.stringContaining(written),
    expect.stringContaining(written),
    expect.stringContaining(written),
    expect.stringContaining(written),
  ]);
});

test("a callback's written type that picks a type parameter", async () => {
  const code = `${lead}declare function on<T>(event: string, listener: (payload: { new: T }) => void): void;
on("change", (payload: { new: Lead }) => payload.new.id);`;
  expect(await problems(code)).toEqual([expect.stringContaining(annotated)]);
});

test("what an argument fixes", async () => {
  const code = `${lead}declare function on<T>(event: T, listener: (payload: { new: T }) => void): void;
declare function set<A, B = A>(key: string, update: (old: B) => B): void;
on("change", (payload: { new: string }) => payload.new);
set<Lead>("lead", (old) => old);
export const a = new Map<string, Lead>();
export const b = new Promise<Lead>((resolve) => { resolve({ id: "1" }); });
export const c = [1, 2].map<string>((n) => String(n));
export const d = [1, 2].reduce((sum: number, n) => sum + n, 0);
export const e = new Set<string>();`;
  expect(await problems(code)).toEqual([]);
});
