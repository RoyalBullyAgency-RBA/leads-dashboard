import { createPortal, flushSync } from "react-dom";
import { useState } from "react";
import { leads, contactHistory } from "@/functions/leads";
import type { overview } from "@/functions/overview";
import type { rangeSearch } from "@/lib/period";
import { ActionButton } from "@/ui/action";
type Summary = NonNullable<Awaited<ReturnType<typeof overview>>>;
type Entry = { contact: string; time: string; summary: string | null; excerpt: string | null };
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
          const events = await contactHistory({
            data: {
              workspace: id,
              anchor: row.event_id,
              person: row.contact,
              until_at: batch.until,
            },
          });
          if (!events) throw Error();
          const event = events.find((e) => e.event_id === row.event_id);
          const excerpt =
            event?.message_body ??
            event?.turns?.find(
              (turn) =>
                turn.speaker === "customer" ||
                (turn.speaker === "caller" && /^(incoming|inbound)$/i.test(event.direction ?? "")),
            )?.text;
          rows.push({
            contact: row.contact.includes(":") ? "Unknown contact" : row.contact,
            time: row.time,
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
  const totals = (
    <div className="space-y-1">
      <p>
        {current.total} contacts · {current.inquiries} inquiries · {current.calls} calls
      </p>
      {previous && (
        <p>
          Previous period · {summary.comparison} · {previous.total} contacts · {previous.inquiries}{" "}
          inquiries
        </p>
      )}
      {current.lines.map((line) => (
        <p key={line.line}>
          {line.source} · {line.line} · {line.count}
        </p>
      ))}
    </div>
  );
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4">
        {totals}
        <ActionButton
          type="button"
          className="rounded-lg bg-teal-800 px-4 py-2 text-white"
          onClick={print}
        >
          Print or Save PDF
        </ActionButton>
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
                <strong>{row.contact}</strong> · {row.time}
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
