// What a click waited on, by counting: rounds of server calls, and reads asked again on a click.
import { describe, expect, it } from "vitest";

import { repeatedReads, rounds } from "../support/clicks.ts";

describe("rounds", () => {
  it("is nought for a click that asked nothing", () => {
    expect(rounds([])).toBe(0);
  });

  it("counts calls made at once as one round", () => {
    expect(
      rounds([
        { name: "a", start: 1, end: 4 },
        { name: "b", start: 2, end: 3 },
      ]),
    ).toBe(1);
  });

  it("counts a call made after another answered as a round of its own", () => {
    expect(
      rounds([
        { name: "who", start: 1, end: 2 },
        { name: "page", start: 3, end: 4 },
      ]),
    ).toBe(2);
  });

  it("follows the longest chain", () => {
    expect(
      rounds([
        { name: "who", start: 1, end: 2 },
        { name: "side", start: 3, end: 8 },
        { name: "page", start: 4, end: 5 },
        { name: "more", start: 6, end: 7 },
      ]),
    ).toBe(3);
  });
});

describe("repeatedReads", () => {
  it("names a read two clicks in a row to different pages both asked for", () => {
    expect(
      repeatedReads([
        { page: "/dashboard", calls: ["whoAmI"] },
        { page: "/settings/account", calls: ["whoAmI"] },
      ]),
    ).toEqual([
      "/dashboard and then /settings/account both asked the server for whoAmI: a layout's read is kept while the tab stays inside it",
    ]);
  });

  it("lets a page's own read through, and the same page read again", () => {
    expect(
      repeatedReads([
        { page: "/dashboard", calls: [] },
        { page: "/settings/team", calls: ["teamPage"] },
        { page: "/settings/team", calls: ["teamPage"] },
        { page: "/settings/account", calls: [] },
      ]),
    ).toEqual([]);
  });
});
