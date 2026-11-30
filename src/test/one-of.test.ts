import { describe, expect, it } from "vitest";
import { oneOf, oneOrNullOf } from "@/lib/one-of";

const HOWS = ["email", "text"] as const;

describe("oneOf", () => {
  it("gives back a value the list holds", () => {
    expect(oneOf(HOWS, "text")).toBe("text");
  });

  it("throws on a value outside the list, naming it", () => {
    expect(() => oneOf(HOWS, "fax")).toThrow('Unexpected value "fax": expected one of email, text');
  });
});

describe("oneOrNullOf", () => {
  it("keeps null, and checks any other value", () => {
    expect(oneOrNullOf(HOWS, null)).toBeNull();
    expect(oneOrNullOf(HOWS, "email")).toBe("email");
    expect(() => oneOrNullOf(HOWS, "")).toThrow('Unexpected value ""');
  });
});
