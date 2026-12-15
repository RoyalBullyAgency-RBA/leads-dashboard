// What a server-rendered page holds of its layouts' reads is kept at the first read, once, and
// not once the reads were forgotten.
import { describe, expect, it } from "vitest";

import { keptReads } from "@/router";

import { keepsFirst } from "./shown-reads";

const asked = () => Promise.reject(new Error("asked the server"));

describe("keepsFirst", () => {
  it("keeps what the page holds at the first read, and runs it once", async () => {
    const { reads, kept } = keptReads();
    let ran = 0;
    keepsFirst(reads, kept, () => {
      ran += 1;
      void kept.who.read("", "enter", () => Promise.resolve({ signedIn: false }));
    });
    expect(ran).toBe(0);
    expect(await kept.who.read("", "stay", asked)).toEqual({ signedIn: false });
    await kept.who.read("", "stay", asked);
    expect(ran).toBe(1);
  });

  it("keeps nothing from the page once the reads were forgotten", async () => {
    const { reads, kept } = keptReads();
    let ran = 0;
    keepsFirst(reads, kept, () => {
      ran += 1;
    });
    reads.forget();
    expect(await kept.who.read("", "stay", () => Promise.resolve({ signedIn: false }))).toEqual({
      signedIn: false,
    });
    expect(ran).toBe(0);
  });
});
