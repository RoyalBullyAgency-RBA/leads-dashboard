// @vitest-environment node
// #133: a browser test reads the fake backend only by waiting for it. The lint check in
// eslint.config.js refuses a synchronous read in a spec, which raced the write it asserted on
// main (e2e/callsling.spec.ts, 2026-11-04).
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function refusals(code: string, filePath = "e2e/example.spec.ts") {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages
    .filter((message) => message.ruleId === "no-restricted-syntax")
    .map((message) => message.line);
}

const spec = (body: string) => `import { expect, test } from "@playwright/test";
import { signedInWith } from "./fake-backend";

test("example", async ({ page }) => {
  const backend = await signedInWith(page, []);
${body}
});
`;

describe("the lint check on reads of the fake backend", () => {
  it("refuses a synchronous expect of its writes, tables or function calls", async () => {
    const code = spec(`  expect(backend.writes).toHaveLength(1);
  expect(backend.tables.callsling_numbers).toEqual([]);
  expect(backend.functionCalls).toEqual(["health-check-now"]);
  expect(backend.writes[0]?.body).toEqual({});
  expect.soft(backend.writes).toEqual([]);`);
    expect(await refusals(code)).toEqual([6, 7, 8, 9, 10]);
  }, 30_000);

  it("refuses its writes or function calls read outside a wait", async () => {
    const code = spec(`  const [write] = backend.writes;
  const calls = backend.functionCalls.length;
  expect(write).toBeDefined();
  expect(calls).toBe(1);`);
    expect(await refusals(code)).toEqual([6, 7]);
  }, 30_000);

  // Sol's review of #133: each of these slipped past the first version of the check.
  it("refuses a read kept in a variable, by a quoted key, or destructured", async () => {
    const code = spec(`  const saved = backend.tables.callsling_numbers;
  let rows;
  rows = backend.tables.clients;
  expect(backend["writes"]).toHaveLength(1);
  expect(backend["tables"].clients).toEqual([]);
  const { writes } = backend;
  const { tables } = backend;
  const { "functionCalls": calls } = backend;
  expect([saved, rows, writes, tables, calls]).toBeDefined();`);
    expect(await refusals(code)).toEqual([6, 8, 9, 10, 11, 12, 13]);
  }, 30_000);

  it("allows waiting for them with expect.poll", async () => {
    const code = spec(`  await expect.poll(() => backend.writes).toEqual([]);
  await expect.poll(() => backend.writes[0]?.body).toEqual({});
  await expect.poll(() => backend.tables.callsling_numbers).toHaveLength(1);
  await expect.poll(() => backend.functionCalls).toEqual(["health-check-now"]);`);
    expect(await refusals(code)).toEqual([]);
  }, 30_000);

  it("allows a test to set the tables up or change them", async () => {
    const code =
      spec(`  backend.tables.clients.push({ id: "x", name: "X", flag: null, created_at: "" });
  backend.tables.health[2] = backend.tables.health[1]!;
  backend.tables.health = backend.tables.health.map((row) => row);`);
    expect(await refusals(code)).toEqual([]);
  }, 30_000);

  it("leaves the fake backend itself alone", async () => {
    const code = `const backend = { writes: [] as unknown[] };
backend.writes.push({});
export const count = backend.writes.length;
`;
    expect(await refusals(code, "e2e/fake-backend.ts")).toEqual([]);
  }, 30_000);
});
