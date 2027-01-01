import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { now } from "@/lib/clock";
import { rangeSearch, resolvePeriod } from "@/lib/period";
import { formatDay, type Period } from "@/lib/time";
import { everyRow, maybe, must } from "@/server/db";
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
        since_at: data.range === "all" ? "-infinity" : current.from.toISOString(),
        until_at: current.to.toISOString(),
        ...(previous
          ? { prior_start: previous.from.toISOString(), prior_end: previous.to.toISOString() }
          : {}),
      }),
    );
    if (!row) return null;
    const days = z
      .object({ first_day: z.iso.date().nullable(), last_day: z.iso.date().nullable() })
      .parse(row);
    const all = data.range === "all";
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
      period: data.range === "all" ? "All time" : label(current),
      comparison: previous ? label(previous) : null,
      from: all ? (days.first_day ?? "") : current.from.toISOString().slice(0, 10),
      through: all
        ? (days.last_day ?? "")
        : new Date(current.to.getTime() - 1).toISOString().slice(0, 10),
    };
  });

const figures = metrics.pick({ total: true, inquiries: true, calls: true, coverage: true });
const card = z.object({
  id: z.guid(),
  name: z.string(),
  metrics: z.object({ current: figures, previous: figures.optional() }),
});
export const agency = createServerFn({ method: "GET" })
  .validator(rangeSearch)
  .handler(async ({ data }) => {
    const { db } = await someone();
    const { current, previous, calendar, label: title } = resolvePeriod(data, now());
    const cards = z.array(card).parse(
      must(
        await db.rpc("agency_overview", {
          since_at: data.range === "all" ? "-infinity" : current.from.toISOString(),
          until_at: current.to.toISOString(),
          ...(previous
            ? { prior_start: previous.from.toISOString(), prior_end: previous.to.toISOString() }
            : {}),
        }),
      ),
    );
    return {
      cards,
      calendar,
      title,
      period: data.range === "all" ? "All time" : label(current),
      comparison: previous ? label(previous) : null,
      from: data.range === "all" ? "" : current.from.toISOString().slice(0, 10),
      through: new Date(current.to.getTime() - 1).toISOString().slice(0, 10),
    };
  });
export const workspaceNames = createServerFn({ method: "GET" }).handler(async () => {
  const { db } = await someone();
  return everyRow(() =>
    db.from("clients").select("id,name", { count: "exact" }).order("name").order("id"),
  );
});
