import { expect, it } from "vitest";

import { recordedEntry } from "../support/entry";

it("accepts parallel entry reads and rejects a silent recorder", () => {
  expect(recordedEntry(["layout", "page"])).toBe(true);
  expect(recordedEntry(["page"])).toBe(true);
  expect(recordedEntry([])).toBe(false);
  expect(recordedEntry([""])).toBe(false);
});
