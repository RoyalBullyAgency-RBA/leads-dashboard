// The CallSling page's temporary import (#40, #42): a Call Reports export (CSV) is picked here and
// sent to the callsling-import function, which checks, reads and stores it. The page then shows
// what the import did per CallSling company. Imported calls show as Messages wherever calls show
// (#43); past imports and removing one come with #44.
import { useQueryClient } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { queryKeys } from "@/hooks/use-routing";
import { importCallReports, type ImportSummary } from "@/lib/callsling";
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
      setState({
        kind: "failed",
        fileName: file.name,
        message: error instanceof Error ? error.message : String(error),
      });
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
    </div>
  );
}

function ImportResult({ fileName, summary }: { fileName: string; summary: ImportSummary }) {
  const companies = [...summary.companies].sort((a, b) => a.company.localeCompare(b.company));
  const total = (key: "added" | "updated" | "alreadyHere" | "unreadable") =>
    companies.reduce((sum, c) => sum + c[key], 0);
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
