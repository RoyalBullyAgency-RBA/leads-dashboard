// The CallSling page's temporary import (#40, #42): a Call Reports export (CSV) is picked here and
// sent to the callsling-import function, which checks, reads and stores it. The page then shows
// what the import did per CallSling company. Imported calls show as Messages wherever calls show
// (#43). Past imports are listed below, and any can be removed after confirming here (#44).
import { useQueryClient } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { errorMessage, queryKeys, useCallSlingImports } from "@/hooks/use-routing";
import {
  importCallReports,
  removeImport,
  type CallSlingImport,
  type ImportSummary,
} from "@/lib/callsling";
import { formatCentral } from "@/lib/messages";
import { cn } from "@/lib/utils";

type State =
  | { kind: "idle" }
  | { kind: "importing"; fileName: string }
  | { kind: "done"; fileName: string; summary: ImportSummary }
  | { kind: "failed"; fileName: string; message: string };

export function CallSlingImport() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const input = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  async function upload(file: File) {
    setState({ kind: "importing", fileName: file.name });
    try {
      const summary = await importCallReports(file.name, await file.text());
      setState({ kind: "done", fileName: file.name, summary });
      // Its calls join the views now rather than at the next refresh.
      void queryClient.invalidateQueries({ queryKey: queryKeys.callslingImports });
    } catch (error) {
      setState({ kind: "failed", fileName: file.name, message: errorMessage(error) });
    } finally {
      // So the same file can be picked again.
      if (input.current) input.current.value = "";
    }
  }

  const importing = state.kind === "importing";
  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-600">
        <li>In CallSling's portal, open Call Reports and choose All Campaigns.</li>
        <li>Tick every tracking number (Check All), then download the CSV.</li>
        <li>Pick that file here. Calls already in the dashboard aren't added twice.</li>
      </ol>
      <label
        className={cn(
          "inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50",
          importing && "pointer-events-none opacity-40",
        )}
      >
        <FileUp className="size-4" aria-hidden />
        {importing ? `Importing ${state.fileName}…` : "Choose a Call Reports CSV"}
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          disabled={importing}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
      </label>
      {state.kind === "failed" && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.fileName}: {state.message}
        </p>
      )}
      {state.kind === "done" && <ImportResult fileName={state.fileName} summary={state.summary} />}
      <PastImports />
    </div>
  );
}

// Every import, newest first, live or removed (#44). A removed one stays, marked with who removed
// it and when; its calls have left the views unless another live import or the webhook has them.
function PastImports() {
  const imports = useCallSlingImports();
  if (imports.error) {
    return (
      <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
        Couldn't load the past imports: {errorMessage(imports.error)}
      </p>
    );
  }
  if (!imports.data?.length) return null;
  const newestFirst = [...imports.data].sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
  return (
    <div>
      <h3 className="text-sm font-medium">Past imports</h3>
      <ul
        aria-label="Past imports"
        className="mt-2 divide-y divide-zinc-100 rounded-lg border border-zinc-200 text-sm"
      >
        {newestFirst.map((upload) => (
          <PastImport key={upload.id} upload={upload} />
        ))}
      </ul>
    </div>
  );
}

function PastImport({ upload }: { upload: CallSlingImport }) {
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const removed = upload.removed_at !== null;

  async function remove() {
    setRemoving(true);
    setError(null);
    try {
      await removeImport(upload.id);
      setConfirming(false);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      // Its calls leave the views now rather than at the next refresh; a refusal may also mean
      // someone else removed it first.
      await queryClient.invalidateQueries({ queryKey: queryKeys.callslingImports });
      setRemoving(false);
    }
  }

  return (
    <li className={cn("space-y-2 px-3 py-2", removed && "bg-zinc-50 text-zinc-500")}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className={cn("font-medium", removed ? "line-through" : "text-zinc-900")}>
              {upload.file_name}
            </span>
            {removed && (
              <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-medium text-zinc-700">
                Removed
              </span>
            )}
          </p>
          <p className="text-zinc-500">
            Uploaded {formatCentral(new Date(upload.uploaded_at))} by{" "}
            {upload.uploaded_by_email ?? "an unknown user"}
          </p>
          <p className="text-zinc-500 tabular-nums">{countsLine(upload.summary)}</p>
          {removed && upload.removed_at && (
            <p className="text-zinc-700">
              Removed {formatCentral(new Date(upload.removed_at))} by{" "}
              {upload.removed_by_email ?? "an unknown user"}
            </p>
          )}
        </div>
        {!removed && !confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50"
          >
            Remove
          </button>
        )}
      </div>
      {!removed && confirming && (
        <div
          role="group"
          aria-label="Confirm removal"
          className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900 ring-1 ring-amber-200"
        >
          <p>
            <span className="font-medium">Remove {upload.file_name}?</span> Its calls leave every
            view, except calls another import or the webhook also has. The import stays listed here
            as removed.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void remove()}
              disabled={removing}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-40"
            >
              {removing ? "Removing…" : "Remove import"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={removing}
              className="rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-sm font-medium hover:bg-amber-100 disabled:opacity-40"
            >
              Keep it
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
          {error}
        </p>
      )}
    </li>
  );
}

type Count = "added" | "updated" | "alreadyHere" | "unreadable";

// One count summed over every company.
function totalOf(summary: ImportSummary, key: Count): number {
  return summary.companies.reduce((sum, c) => sum + c[key], 0);
}

function countsLine(summary: ImportSummary): string {
  const total = (key: Count) => totalOf(summary, key);
  return [
    `${summary.rowsRead} ${summary.rowsRead === 1 ? "row" : "rows"} read`,
    `${total("added")} added`,
    `${total("updated")} updated`,
    `${total("alreadyHere")} already here`,
    `${total("unreadable")} unreadable`,
  ].join(" · ");
}

function ImportResult({ fileName, summary }: { fileName: string; summary: ImportSummary }) {
  const companies = [...summary.companies].sort((a, b) => a.company.localeCompare(b.company));
  const total = (key: Count) => totalOf(summary, key);
  return (
    <section aria-label="Import result" className="space-y-3">
      <p className="text-sm">
        <span className="font-medium">{fileName}</span>: imported.{" "}
        <span className="text-zinc-600">
          {summary.rowsRead} {summary.rowsRead === 1 ? "row" : "rows"} read; compare with the
          portal's "calls" count.
        </span>
      </p>
      <div className="overflow-x-auto rounded-lg border border-zinc-200">
        <table aria-label="Import counts by company" className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
            <tr>
              <th className="px-3 py-2 font-medium">Company</th>
              <th className="px-3 py-2 text-right font-medium">Added</th>
              <th className="px-3 py-2 text-right font-medium">Updated</th>
              <th className="px-3 py-2 text-right font-medium">Already here</th>
              <th className="px-3 py-2 text-right font-medium">Unreadable</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 tabular-nums">
            {companies.map((c) => (
              <tr key={c.company}>
                <td className="px-3 py-2">{c.company || "(no company)"}</td>
                <td className="px-3 py-2 text-right">{c.added}</td>
                <td className="px-3 py-2 text-right">{c.updated}</td>
                <td className="px-3 py-2 text-right">{c.alreadyHere}</td>
                <td className={cn("px-3 py-2 text-right", c.unreadable > 0 && "text-red-700")}>
                  {c.unreadable}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-zinc-200 font-medium tabular-nums">
            <tr>
              <td className="px-3 py-2">Total</td>
              <td className="px-3 py-2 text-right">{total("added")}</td>
              <td className="px-3 py-2 text-right">{total("updated")}</td>
              <td className="px-3 py-2 text-right">{total("alreadyHere")}</td>
              <td className="px-3 py-2 text-right">{total("unreadable")}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {summary.unreadable.length > 0 && (
        <div>
          <h3 className="text-sm font-medium">Rows that couldn't be read</h3>
          <p className="text-sm text-zinc-500">These were left out; the rest were imported.</p>
          <ul
            aria-label="Unreadable rows"
            className="mt-2 divide-y divide-zinc-100 rounded-lg border border-zinc-200 text-sm"
          >
            {summary.unreadable.map((row) => (
              <li key={row.line} className="px-3 py-2">
                <span className="font-medium tabular-nums">Line {row.line}</span>
                <span className="text-zinc-500"> · {row.company || "(no company)"}: </span>
                {row.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
