import { expect, it } from "vitest";
import { readable } from "./transcript";
it("keeps timestamps and evidence independent of estimated roles", () => {
  const lines = readable(
    [
      { start: 0, end: 2, text: "How can we help?" },
      { start: 2, end: 5, text: "I need a quote." },
      { start: 6, end: 7, text: "Okay." },
    ],
    "I need a quote.",
  );
  expect(lines.map((l) => [l.role, l.start, !!l.evidence])).toEqual([
    ["Business", 0, false],
    ["Contact", 2, true],
    [undefined, 6, false],
  ]);
});
