import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { maybe } from "@/server/db";
import { someone } from "@/server/session";
import { now } from "@/lib/clock";
import { formatMoment, formatDay } from "@/lib/time";

import { leadsRange, rangeSearch, resolvePeriod } from "@/lib/period";
export const periodSearch = rangeSearch.extend({
  page: z.number().int().min(0).max(1000000).optional(),
  q: z.string().max(200).optional(),
  category: z.enum(["Inquiry", "Spam", "Other", "Unclear"]).optional(),
  activity: z.enum(["Missed calls", "Recordings", "Calls", "Texts"]).optional(),
  source: z.string().optional(),
  all: z.boolean().optional(),
});
const answer = z.object({
  first_day: z.iso.date().nullable(),
  last_day: z.iso.date().nullable(),
  name: z.string(),
  sources: z.array(z.string()),
  count: z.number(),
  total: z.number(),
  rows: z.array(
    z.object({
      contact: z.string(),
      source: z.string(),
      event_id: z.string(),
      evidence_id: z.string().nullish(),
      occurred_at: z.string(),
      direction: z.string().nullable(),
      outgoing: z.boolean().nullable(),
      status: z.string().nullable(),
      summary: z.string().nullable(),
      verdict: z.enum(["Inquiry", "Other", "Spam", "Unclear"]),
    }),
  ),
});
export const leads = createServerFn({ method: "GET" })
  .validator(periodSearch.extend({ id: z.string() }))
  .handler(async ({ data }) => {
    if (!z.guid().safeParse(data.id).success) return null;
    const { db } = await someone();
    const clock = now();
    const {
      current: { from, to },
      label,
      calendar,
    } = resolvePeriod(leadsRange(data), clock);
    const result = maybe(
      await db.rpc("lead_page", {
        workspace: data.id,
        since_at: data.range === "all" ? "-infinity" : from.toISOString(),
        until_at: to.toISOString(),
        page_index: data.page ?? 0,
        show_all: data.all ?? false,
        query_text: data.q ?? "",
        category: data.category ?? "",
        activity_filter: data.activity ?? "",
        channel: data.source ?? "",
      }),
    );
    if (!result) return null;
    const page = answer.parse(result);
    return {
      ...page,
      until: to.toISOString(),
      from: data.range === "all" ? (page.first_day ?? "") : from.toISOString().slice(0, 10),
      through:
        data.range === "all"
          ? (page.last_day ?? "")
          : new Date(to.getTime() - 1).toISOString().slice(0, 10),
      title: label,
      calendar,
      period:
        data.range === "all"
          ? "All time"
          : formatDay(from, "UTC") + " – " + formatDay(new Date(to.getTime() - 1), "UTC"),
      rows: page.rows.map((row) => ({
        ...row,
        time: formatMoment(new Date(row.occurred_at), "UTC"),
      })),
    };
  });
const entry = z.object({
  event_id: z.string(),
  occurred_at: z.string(),
  direction: z.string().nullable(),
  status: z.string().nullable(),
  message_body: z.string().nullable(),
  source: z.string(),
  duration: z.string().nullable(),
  recording: z.enum(["saved", "pending", "gone"]).nullable(),
  turns: z
    .array(
      z.object({
        speaker: z.string().nullable(),
        text: z.string(),
        start: z.number().optional(),
        end: z.number().optional(),
      }),
    )
    .nullable(),
  segments: z
    .array(
      z.object({
        text: z.string(),
        start: z.number().nonnegative(),
        end: z.number().nonnegative(),
        group: z.number().int().optional(),
      }),
    )
    .nullish(),
  classified: z.boolean(),
  call_summary: z.string().nullish(),
  passage: z.string().nullish(),
});
export const contactHistory = createServerFn({ method: "GET" })
  .validator(
    z.object({
      workspace: z.guid(),
      anchor: z.string(),
      person: z.string(),
      until_at: z.iso.datetime(),
    }),
  )
  .handler(async ({ data }) => {
    const { db } = await someone();
    const result = maybe(await db.rpc("contact_history", data));
    if (!result) return null;
    return z
      .array(entry)
      .parse(result)
      .map((row) => ({
        ...row,
        time: formatMoment(new Date(row.occurred_at), "UTC"),
      }));
  });
