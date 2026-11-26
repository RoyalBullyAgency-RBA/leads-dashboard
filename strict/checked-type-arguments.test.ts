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

test("a type parameter that only positions that check nothing name", async () => {
  const code = `${lead}declare function readAll<T>(table: string, key: keyof T & string, where?: Partial<Record<keyof T & string, string>>): Promise<T[]>;
declare function patch<T>(changes: Partial<T>): Promise<T>;
declare function field<T, K extends string>(value: T[K]): T;
declare function pick<T>(value: T extends string ? number : boolean): T;
type Loose<T> = { [K in keyof T]?: T[K] };
declare function loose<T>(value: Loose<T>): T;
export const a = readAll<Lead>("leads", "id");
export const b = patch<Lead>({});
export const c = field<Lead, "id">("1");
export const d = pick<Lead>(true);
export const e = loose<Lead>({});`;
  // `field` fixes neither `T` nor `K`.
  expect(await problems(code)).toEqual([
    expect.stringContaining(written),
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
export const e = new Set<string>();
declare function prop<T, K extends keyof T>(value: T, key: K): T[K];
declare function frozen<T>(value: Readonly<T>): T;
declare function whole<T>(value: Required<T>): T;
type Box<T> = { value: T };
declare function unbox<T>(box: Box<T>): T;
export const f = prop<Lead, "id">({ id: "1" }, "id");
export const g = frozen<Lead>({ id: "1" });
export const h = whole<Lead>({ id: "1" });
export const i = unbox<Lead>({ value: { id: "1" } });
declare function update<T>(key: string, updater: (old: NoInfer<T> | undefined) => NoInfer<T>): void;
update<Lead>("lead", (old) => old ?? { id: "1" });`;
  expect(await problems(code)).toEqual([]);
});
