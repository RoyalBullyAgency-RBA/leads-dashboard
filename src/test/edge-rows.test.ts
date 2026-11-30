// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  booleanIn,
  firstRowOf,
  numberIn,
  rowsOf,
  textIn,
  textOrNullIn,
} from "../../supabase/functions/_shared/rows";

describe("an edge function's rows from the database", () => {
  it("reads no rows as none, and the first row of some", () => {
    expect(rowsOf(null)).toEqual([]);
    expect(firstRowOf(null)).toBeNull();
    expect(firstRowOf([])).toBeNull();
    expect(firstRowOf([{ added: true }, { added: false }])).toEqual({ added: true });
  });

  it("refuses an answer that isn't rows", () => {
    expect(() => rowsOf({ added: true })).toThrow("The database sent something other than rows");
    expect(() => rowsOf([1])).toThrow("The database sent a row that isn't an object");
  });

  it("reads each column as the database declares it, and throws on another type", () => {
    const row = { call_id: "c1", attempts: 2, added: false, first_404_at: null };

    expect(textIn(row, "call_id")).toBe("c1");
    expect(numberIn(row, "attempts")).toBe(2);
    expect(booleanIn(row, "added")).toBe(false);
    expect(textOrNullIn(row, "first_404_at")).toBeNull();
    expect(textOrNullIn(row, "call_id")).toBe("c1");
    expect(() => textIn(row, "attempts")).toThrow("The database sent attempts as number");
    expect(() => numberIn(row, "call_id")).toThrow("The database sent call_id as string");
    expect(() => booleanIn(row, "missing")).toThrow("The database sent missing as undefined");
    expect(() => textOrNullIn(row, "added")).toThrow("The database sent added as boolean");
  });
});
