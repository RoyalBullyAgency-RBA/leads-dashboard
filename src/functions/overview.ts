import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { now } from "@/lib/clock";
import { rangeSearch, resolvePeriod } from "@/lib/period";
import { formatDay, type Period } from "@/lib/time";
import { maybe } from "@/server/db";
import { someone } from "@/server/session";
const recent = z.object({
  contact: z.string(),
  id: z.string(),
  at: z.string(),
  direction: z.string().nullable(),
  status: z.string().nullable(),
  summary: z.string().nullable(),
  verdict: z.enum(["Inquiry", "Unclear", "Spam", "Other"]),
});
const metrics = z.object({
  total: z.number(),
  inquiries: z.number(),
  spam: z.number(),
  other: z.number(),
  unclear: z.number(),
  calls: z.number(),
  coverage: z.enum(["full", "partial", "absent"]),
  bars: z.array(z.number()),
  lines: z.array(z.object({ line: z.string(), source: z.string(), count: z.number() })),
});
function label(p: Period) {
  return formatDay(p.from, "UTC") + " – " + formatDay(new Date(p.to.getTime() - 1), "UTC");
}
export const overview = createServerFn({ method: "GET" })
  .validator(rangeSearch.extend({ id: z.string() }))
  .handler(async ({ data }) => {
    if (!z.guid().safeParse(data.id).success) return null;
    const { db } = await someone();
    const { current, previous, calendar, label: title } = resolvePeriod(data, now());
    const row = maybe(
      await db.rpc("client_overview", {
        workspace: data.id,
        since_at: current.from.toISOString(),
        until_at: current.to.toISOString(),
        ...(previous
          ? { prior_start: previous.from.toISOString(), prior_end: previous.to.toISOString() }
          : {}),
      }),
    );
    if (!row) return null;
    return {
      ...z
        .object({
          name: z.string(),
          linked: z.boolean(),
          current: metrics.extend({ recent: z.array(recent) }),
          previous: metrics.optional(),
        })
        .parse(row),
      calendar,
      title,
      period: label(current),
      comparison: previous ? label(previous) : null,
      from: current.from.toISOString().slice(0, 10),
      through: new Date(current.to.getTime() - 1).toISOString().slice(0, 10),
    };
  });
