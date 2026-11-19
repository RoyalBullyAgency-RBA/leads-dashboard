// The phone reading a Job and a Lead are matched by (#224, Implementation Decisions): non-digits
// stripped, the last ten kept when there are ten or more. Made-up numbers only.
import { describe, expect, it } from "vitest";
import { phoneMatchDigits } from "@/lib/phone-match";
import { formatPhone } from "@/lib/messages";

describe("phoneMatchDigits", () => {
  it("keeps the last ten digits of a number with ten or more", () => {
    expect(phoneMatchDigits("(214) 555-0101")).toBe("2145550101");
    expect(phoneMatchDigits("+1 972-555-0102")).toBe("9725550102");
    // A 00 dialing prefix and a country code before ten local digits (review 1 of #242, F4).
    expect(phoneMatchDigits("00 1 469 555 0103")).toBe("4695550103");
    expect(phoneMatchDigits("+52 1 469 555 0104")).toBe("4695550104");
  });

  it("gives none for a number of fewer than ten digits", () => {
    expect(phoneMatchDigits("555-0105")).toBeNull();
    expect(phoneMatchDigits("")).toBeNull();
  });

  it("leaves the Leads display as it was: a number that isn't US is shown as stored", () => {
    expect(formatPhone("+442079460958")).toBe("+442079460958");
    expect(formatPhone("+19725550102")).toBe("(972) 555-0102");
  });
});
