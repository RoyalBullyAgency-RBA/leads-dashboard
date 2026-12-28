import { expect, it } from "vitest";
import { resolvePeriod, rangeSearch } from "./period";
it("clips elapsed days at leap February and navigates across years", () => {
  const clock = new Date("2024-03-31T13:00Z");
  expect(resolvePeriod({}, clock).previous).toEqual({
    from: new Date("2024-02-01"),
    to: new Date("2024-03-01"),
  });
  expect(resolvePeriod({ month: "2024-01" }, clock).previous?.from).toEqual(new Date("2023-12-01"));
  expect(resolvePeriod({ range: "last" }, clock).current.to).toEqual(new Date("2024-03-01"));
  expect(resolvePeriod({ range: "all" }, clock).previous).toBeNull();
  expect(resolvePeriod({ days: 7, compare: false }, clock).previous).toBeNull();
});
it("includes both UTC dates across DST and compares equal days", () => {
  const clock = new Date("2026-12-01");
  const result = resolvePeriod({ start: "2026-03-07", end: "2026-03-09" }, clock);
  expect(result.current.to).toEqual(new Date("2026-03-10"));
  expect(result.previous?.from).toEqual(new Date("2026-03-04"));
  expect(rangeSearch.safeParse({ start: "2025-02-29" }).success).toBe(false);
  expect(() => resolvePeriod({ start: "2026-03-10", end: "2026-03-09" }, clock)).toThrow();
});
it("compares elapsed calendar dates and preserves rolling link boundaries", () => {
  const clock = new Date("2026-12-13T11:13Z");
  expect(resolvePeriod({}, clock).previous).toEqual({
    from: new Date("2026-11-01"),
    to: new Date("2026-11-14"),
  });
  for (const days of [7, 30, 60] as const) {
    const { current, previous } = resolvePeriod({ days, end: "2026-11-30" }, clock);
    expect(current.to).toEqual(new Date("2026-12-01"));
    expect(current.to.getTime() - current.from.getTime()).toBe(days * 86400000);
    expect(previous?.to).toEqual(current.from);
  }
});
