// @vitest-environment node
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { LoadTally, readCopy, whyNotLoaded } from "./callsling-copy.ts";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "callsling-copy-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

function copyOf(entries: object[], files: Record<string, string>) {
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
  writeFileSync(
    join(dir, "manifest.jsonl"),
    entries.map((entry) => JSON.stringify(entry)).join("\r\n") + "\n\n",
  );
}

test("readCopy keeps the pages of the endpoints the app keeps, as they were read", () => {
  copyOf(
    [
      {
        endpoint: "all-calls",
        http: 200,
        file: "calls-1.json",
        sha256: sha256("[1]"),
        fetched_at: "2026-10-21T01:02:03Z",
      },
      { endpoint: "call-recordings", http: 404, file: "recordings-1.json" },
    ],
    { "calls-1.json": "[1]" },
  );
  expect(readCopy(dir)).toEqual({
    pages: [{ endpoint: "all-calls", read_at: "2026-10-21T01:02:03Z", body: "[1]" }],
    problems: [],
  });
});

test("readCopy names each page CallSling refused or that doesn't match its hash", () => {
  copyOf(
    [
      { endpoint: "all-text", http: 500, file: "text-1.json" },
      {
        endpoint: "all-text",
        http: 200,
        file: "text-2.json",
        sha256: sha256("other"),
        fetched_at: "x",
      },
    ],
    { "text-2.json": "[2]" },
  );
  expect(readCopy(dir).problems).toEqual([
    "text-1.json: CallSling answered HTTP 500",
    "text-2.json: its sha256 doesn't match the manifest",
  ]);
});

test("LoadTally adds up what each answer stored, by endpoint", () => {
  const tally = new LoadTally();
  tally.add({ pages: [{ endpoint: "all-calls", rows: 3, stored: 2 }] });
  tally.add({
    pages: [
      { endpoint: "all-calls", rows: 4, stored: 0 },
      { endpoint: "all-text", rows: 1, stored: 1 },
    ],
  });
  expect(tally.report()).toEqual([
    "\nendpoint           pages   rows  stored now",
    "all-calls              2      7           2",
    "all-text               1      1           1",
  ]);
});

test("LoadTally refuses an answer that isn't a count of pages", () => {
  expect(() => {
    new LoadTally().add({ pages: [{ endpoint: "all-calls", rows: "3", stored: 2 }] });
  }).toThrow();
});

test("whyNotLoaded gives the function's own error, or else the error's message", async () => {
  const answer = () => new Response(JSON.stringify({ error: "At most 10 pages at a time" }));
  expect(
    await whyNotLoaded(new Error("Edge Function returned a non-2xx status code"), answer()),
  ).toBe("At most 10 pages at a time");
  expect(await whyNotLoaded(new Error("Failed to send a request"), undefined)).toBe(
    "Failed to send a request",
  );
  expect(await whyNotLoaded(new Error("Relay error"), new Response("not json"))).toBe(
    "Relay error",
  );
});
