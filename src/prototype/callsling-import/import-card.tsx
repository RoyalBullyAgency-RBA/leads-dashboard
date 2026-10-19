// PROTOTYPE, throwaway: the import on the CallSling page, the same place in every variant. The
// file picker is a stub: nothing is read or stored.
import { Link } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { IMPORTED_AT, IMPORTED_BY, IMPORT_FILE, fakeImport } from "./fake-imports";
import { currentVariant } from "./variant";

export function ImportCard() {
  const variant = currentVariant();
  const { perCampaign } = fakeImport();
  const total = perCampaign.reduce((sum, c) => sum + c.added, 0);
  const when = new Date(IMPORTED_AT).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <section
      aria-labelledby="callsling-import"
      className="rounded-xl border border-zinc-200 bg-white p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-lg">
          <h2 id="callsling-import" className="font-semibold tracking-tight">
            Import a Call Reports export
            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 align-middle text-xs font-medium text-amber-900">
              Temporary
            </span>
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Until CallSling lets the API in, past calls come from the CSV on its Call Reports page
            (All Campaigns, every tracking number ticked). A call already here is skipped, by its
            CallSling call ID. When the API works, it replaces every imported call.
          </p>
        </div>
        <button
          type="button"
          title="Prototype: the upload isn't built"
          className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        >
          <FileUp className="size-4" /> Choose CSV…
        </button>
      </div>

      <div className="mt-5 rounded-lg border border-zinc-200">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-100 px-4 py-3">
          <p className="text-sm">
            <span className="font-medium">Last import</span>{" "}
            <span className="text-zinc-500">
              {when} (Central) · {IMPORT_FILE} · by {IMPORTED_BY}
            </span>
          </p>
          <button
            type="button"
            className="text-xs font-medium text-red-700 underline underline-offset-2"
          >
            Remove this import
          </button>
        </div>
        <p className="px-4 pt-3 text-sm">
          <span className="font-semibold tabular-nums">{total.toLocaleString()}</span> added ·{" "}
          <span className="tabular-nums">0</span> already here ·{" "}
          <span className="tabular-nums">0</span> couldn't be read · portal said 1,626
        </p>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-zinc-500">
            <tr>
              <th className="px-4 py-2 font-medium">Campaign</th>
              <th className="px-4 py-2 font-medium">Company</th>
              <th className="px-4 py-2 text-right font-medium">Added</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {perCampaign.map((c) => (
              <tr key={c.campaign}>
                <td className="px-4 py-2">{c.campaign}</td>
                <td className="px-4 py-2 text-zinc-600">{c.company}</td>
                <td className="px-4 py-2 text-right tabular-nums">{c.added}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-zinc-100 px-4 py-3 text-sm text-zinc-500">
          {variant === "B" ? (
            <>
              Imported calls are kept apart from the Client views:{" "}
              <Link
                to="/imported-prototype"
                className="font-medium text-zinc-800 underline underline-offset-2"
              >
                see them on Imported calls
              </Link>
              .
            </>
          ) : (
            "They're in each Client's view with its other calls; an unassigned company's are in Unassigned."
          )}
        </p>
      </div>
    </section>
  );
}
