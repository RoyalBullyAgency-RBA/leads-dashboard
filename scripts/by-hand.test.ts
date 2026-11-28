// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readEnv } from "./by-hand.ts";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "by-hand-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

test("readEnv reads NAME=value lines, quoted or not, and skips the rest", () => {
  const file = join(dir, ".env");
  writeFileSync(file, 'FIRST=one\r\n# a comment\n  SECOND = "two words" \nlower=no\nEMPTY=\n');
  expect(readEnv(file)).toEqual({ FIRST: "one", SECOND: "two words", EMPTY: "" });
});

test("readEnv reads nothing from a file that isn't there", () => {
  expect(readEnv(join(dir, "missing"))).toEqual({});
});
