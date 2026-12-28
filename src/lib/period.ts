import { z } from "zod";
import { lastDays, type Period } from "./time";
export const rangeSearch = z.object({
  days: z.union([z.literal(7), z.literal(30), z.literal(60)]).optional(),
  range: z.enum(["this", "last", "all"]).optional(),
  month: z
    .string()
    .regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/)
    .optional(),
  start: z.iso.date().optional(),
  end: z.iso.date().optional(),
  compare: z.boolean().optional(),
});
type Range = z.infer<typeof rangeSearch>;
export function leadsRange(input: Range): Range {
  return {
    ...input,
    days: input.range || input.month || input.start ? undefined : (input.days ?? 60),
  };
}

export function workspaceRange(pathname: string, search: unknown) {
  const range = rangeSearch.parse(search);
  return pathname.endsWith("/leads") ? leadsRange(range) : range;
}

const day = 86400000;
export function resolvePeriod(input: Range, clock: Date) {
  const today = new Date(
    Math.min(clock.getTime(), input.end ? Date.parse(input.end) + day - 1 : Infinity),
  );
  const midnight = new Date(Math.floor(today.getTime() / day) * day);
  const through = new Date(midnight.getTime() + day);
  const anchor = input.month ? new Date(input.month + "-01") : midnight;
  const month = (offset: number) =>
    new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + offset, 1));
  function result(label: string, current: Period, previous: Period | null) {
    if (!(current.from < current.to)) throw new Error("Invalid date range");
    return {
      label,
      current,
      previous: input.compare === false ? null : previous,
      calendar: month(0).toISOString().slice(0, 7),
    };
  }
  if (input.range === "all") return result("All time", { from: new Date(0), to: through }, null);
  if (input.days || input.start) {
    const to = input.start
      ? through
      : input.end
        ? new Date(Math.min(Date.parse(input.end) + day, clock.getTime()))
        : clock;
    const current = input.start
      ? { from: new Date(input.start), to }
      : lastDays(to, input.days ?? 60);
    const previous = {
      from: new Date(2 * current.from.getTime() - to.getTime()),
      to: current.from,
    };
    return result(input.start ? "Custom dates" : "Last " + input.days + " days", current, previous);
  }
  if (input.month || input.range === "last") {
    const i = input.month ? 0 : -1;
    return result(
      input.month ?? "Last month",
      { from: month(i), to: month(i + 1) },
      { from: month(i - 1), to: month(i) },
    );
  }
  return result(
    "This month",
    { from: month(0), to: through },
    {
      from: month(-1),
      to: new Date(Math.min(month(0).getTime(), month(-1).getTime() + midnight.getUTCDate() * day)),
    },
  );
}
