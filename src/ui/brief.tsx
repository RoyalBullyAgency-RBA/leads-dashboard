import { Printer } from "lucide-react";
import { initials } from "@/lib/people";
import { createPortal, flushSync } from "react-dom";
import { useState } from "react";
import { leads, contactHistory } from "@/functions/leads";
import type { overview } from "@/functions/overview";
import type { rangeSearch } from "@/lib/period";
import { ActionButton } from "@/ui/action";
type Summary = NonNullable<Awaited<ReturnType<typeof overview>>>;
type Entry = {
  source: string;
  channel: string;
  contact: string;
  time: string;
  summary: string | null;
  excerpt: string | null;
};
export function Brief({
  id,
  summary,
  period,
}: {
  id: string;
  summary: Summary;
  period: typeof rangeSearch._output;
}) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState(false);
  const { current, previous } = summary;
  async function print() {
    setError(false);
    const rows: Entry[] = [];
    const seen = new Set<string>();
    try {
      for (let page = 0; ; page++) {
        const batch = await leads({
          data: { ...period, id, category: "Inquiry", all: true, page },
        });
        if (
          !batch ||
          batch.count !== current.inquiries ||
          (!batch.rows.length && rows.length < batch.count)
        )
          throw Error();
        for (const row of batch.rows) {
          if (seen.has(row.contact) || row.verdict !== "Inquiry") throw Error();
          seen.add(row.contact);
          if (!row.evidence_id) throw Error("Missing inquiry evidence");
          const events = await contactHistory({
            data: {
              workspace: id,
              anchor: row.evidence_id,
              person: row.contact,
              until_at: batch.until,
            },
          });
          if (!events) throw Error();
          const event = events.find((e) => e.event_id === row.evidence_id);
          if (!event?.passage) throw Error("Missing source passage");
          const excerpt = event.passage;
          rows.push({
            contact: row.contact.includes(":") ? "Unknown contact" : row.contact,
            time: event.time,
            source: event.source,
            channel: event.event_id.startsWith("call:") ? "Call" : "Text",
            summary: row.summary,
            excerpt: excerpt ?? null,
          });
        }
        if (rows.length === batch.count) break;
      }
      flushSync(() => setEntries(rows));
      window.print();
    } catch {
      setError(true);
    } finally {
      setEntries(null);
    }
  }
  const comparison =
    previous &&
    (previous.coverage === "absent" ? (
      "Previous period unavailable."
    ) : (
      <>
        Previous period · {summary.comparison} · {previous.total}{" "}
        {previous.total === 1 ? "contact" : "contacts"} · {previous.inquiries}{" "}
        {previous.inquiries === 1 ? "inquiry" : "inquiries"}
      </>
    ));
  const totals = (
    <div className="space-y-1">
      <p>
        {current.total} {current.total === 1 ? "contact" : "contacts"} · {current.inquiries}{" "}
        {current.inquiries === 1 ? "inquiry" : "inquiries"} · {current.calls}{" "}
        {current.calls === 1 ? "call" : "calls"}
      </p>
      {comparison && <p>{comparison}</p>}
      {current.lines.map((line) => (
        <p key={JSON.stringify([line.source, line.line])}>
          {line.source} · {line.line} · {line.count}
        </p>
      ))}
    </div>
  );
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3 py-5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-lg border bg-card text-xs"
          >
            {initials(summary.name)}
          </span>
          <div className="wrap-anywhere">
            <h1 className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
              Client report
            </h1>
            <p className="text-xl font-semibold tracking-tight">{summary.name}</p>
          </div>
        </div>
        <p className="text-sm sm:ml-auto">{summary.period} UTC</p>
        <ActionButton
          type="button"
          className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm hover:bg-muted"
          onClick={print}
        >
          <Printer aria-hidden className="size-4" />
          Print or Save PDF
        </ActionButton>
      </header>
      <div className="grid gap-6 rounded-xl border border-t-4 border-t-teal-600 bg-card p-4 shadow-sm sm:p-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="space-y-3">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            <span className="text-teal-400">
              {current.inquiries} {current.inquiries === 1 ? "inquiry" : "inquiries"}
            </span>{" "}
            from {current.total} active {current.total === 1 ? "contact" : "contacts"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {current.calls} {current.calls === 1 ? "call" : "calls"} during this period.{" "}
            {comparison}
          </p>
          {current.coverage !== "full" && (
            <p className="text-sm">
              {current.coverage === "absent"
                ? "No history for this period."
                : "Partial history for this period."}
            </p>
          )}
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {(
              [
                ["Inquiries", current.inquiries, "bg-teal-600"],
                ["Unclear", current.unclear, "bg-amber-500"],
                ["Spam", current.spam, "bg-rose-500"],
                ["Other", current.other, "bg-slate-400"],
              ] as const
            ).map(([name, count, color]) => (
              <div key={name} className="space-y-1">
                <dt className="text-sm text-muted-foreground">{name}</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {count}
                  <div className="mt-2 h-1.5 rounded-full bg-muted">
                    <div
                      className={"h-full rounded-full " + color}
                      style={{ width: (100 * count) / Math.max(1, current.total) + "%" }}
                    />
                  </div>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="space-y-3 lg:border-l lg:pl-6">
          <h2 className="text-lg font-semibold">Inquiry sources</h2>
          {!current.lines.length && <p className="text-sm">No inquiries.</p>}
          {current.lines.map((line) => (
            <div
              className="flex justify-between gap-2 text-sm wrap-anywhere"
              key={JSON.stringify([line.source, line.line])}
            >
              <div>
                {line.source}
                <p className="text-xs text-muted-foreground">{line.line}</p>
              </div>
              <strong>{line.count}</strong>
            </div>
          ))}
        </section>
      </div>
      {error && (
        <p role="alert">Could not load the entire brief. Refresh the report and try again.</p>
      )}
      {entries &&
        createPortal(
          <section id="inquiry-brief" className="hidden print:block">
            <style>
              {
                "@media print {body > *:not(#inquiry-brief){display:none!important} body,html{overflow:visible!important;height:auto!important} #inquiry-brief{color:black;background:white;overflow-wrap:anywhere} #inquiry-brief article{break-inside:avoid} }"
              }
            </style>
            <h1 className="text-xl font-semibold">{summary.name} · Inquiry brief</h1>
            <p>{summary.period} UTC</p>
            {totals}
            {!entries.length && <p>No inquiries this period.</p>}
            {entries.map((row) => (
              <article key={row.contact + row.time} className="mt-4 border-t pt-3">
                <strong>{row.contact}</strong> · {row.time} · {row.channel} · {row.source}
                <p>{row.summary ?? "Summary unavailable"}</p>
                {row.excerpt && row.excerpt !== row.summary && (
                  <blockquote>{row.excerpt}</blockquote>
                )}
              </article>
            ))}
          </section>,
          document.body,
        )}
    </>
  );
}
