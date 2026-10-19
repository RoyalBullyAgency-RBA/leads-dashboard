// PROTOTYPE, throwaway (variant B): imported calls on their own temporary page, as the CSV gave
// them, and kept out of the Client views.
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { IMPORT_FILE, fakeImport } from "@/prototype/callsling-import/fake-imports";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/imported-prototype")({
  head: () => ({ meta: [{ title: "Imported calls · Leads Dashboard" }] }),
  component: ImportedPage,
});

const COLUMNS = [
  "Company",
  "Source",
  "Date & Time",
  "Caller Number",
  "Tracking Number",
  "Location",
  "Call Status",
  "Duration",
  "Tag",
  "Recording",
  "Notes",
];

function ImportedPage() {
  const { session } = Route.useRouteContext();
  const { rows, perCampaign } = fakeImport();
  const [campaign, setCampaign] = useState<string | null>(null);
  const shown = useMemo(
    () => (campaign ? rows.filter((r) => r["Company"] === campaign) : rows).slice(0, 200),
    [rows, campaign],
  );
  return (
    <AppShell
      session={session}
      view={{ kind: "agency", page: "imported" }}
      title="Imported calls (temporary)"
      subtitle={`${rows.length.toLocaleString()} calls from ${IMPORT_FILE}, exactly as exported. Not in any Client's view; they're replaced when CallSling's API works.`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {[{ campaign: null as string | null, added: rows.length }, ...perCampaign].map((c) => (
            <button
              key={c.campaign ?? "all"}
              type="button"
              onClick={() => setCampaign(c.campaign)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium",
                campaign === c.campaign
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50",
              )}
            >
              {c.campaign ?? "All"} <span className="tabular-nums opacity-70">{c.added}</span>
            </button>
          ))}
        </div>
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c} className="whitespace-nowrap px-3 py-3 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {shown.map((row) => (
                <tr key={row["Recording"]}>
                  {COLUMNS.map((c) => (
                    <td key={c} className="whitespace-nowrap px-3 py-2 tabular-nums">
                      {row[c]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="p-3 text-xs text-zinc-500">
            Showing the first 200 rows (by call ID, newest first).
          </p>
        </div>
      </div>
    </AppShell>
  );
}
