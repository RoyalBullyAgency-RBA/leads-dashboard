// Health (#96, spec #95), in the agency view: one row per dependency calls and texts rely on, grouped
// by system, each with its latest result, so a break says which part broke. Below them, every change
// of a row's status, so a failure that healed before anyone looked is still on record. The page only
// reads; the results are recorded by the database's own check every 5 minutes, the sync, the
// recordings step and "Check now".
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { CircleCheck, CircleDashed, CircleMinus, CircleX, Info, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { LoadError } from "@/components/message-list";
import { errorMessage, queryKeys, useHealth, useHealthChanges } from "@/hooks/use-routing";
import {
  checkNow,
  healthRowLabel,
  healthSections,
  localTimesIn,
  type HealthChange,
  type HealthRow,
  type HealthSection,
  type HealthStatus,
} from "@/lib/health";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/health")({
  head: () => ({ meta: [{ title: "Health · Leads Dashboard" }] }),
  component: HealthPage,
});

// "Recent changes" shows this many at first, and this many more each time.
const CHANGES_PAGE = 50;

function HealthPage() {
  const { session } = Route.useRouteContext();
  const health = useHealth();

  return (
    <AppShell
      session={session}
      view={{ kind: "agency", page: "health" }}
      title="Health"
      subtitle="Every part calls, texts and emails pass through on their way into the dashboard, and whether it's working. Checked every 5 minutes and on every sync; this page re-reads every 10 seconds."
    >
      <div className="mx-auto max-w-3xl space-y-6">
        {health.error && (
          <LoadError message={errorMessage(health.error)} stale={health.data !== undefined} />
        )}
        {health.data ? (
          healthSections(health.data).map((section) => (
            <SystemSection key={section.system} section={section} />
          ))
        ) : health.error ? null : (
          <p className="text-sm text-zinc-500">Loading…</p>
        )}
        <RecentChanges />
      </div>
    </AppShell>
  );
}

function SystemSection({ section }: { section: HealthSection }) {
  const id = `health-${section.system}`;
  return (
    <section aria-labelledby={id} className="rounded-xl border border-zinc-200 bg-white">
      <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-1">
        <h2 id={id} className="font-semibold tracking-tight">
          {section.label}
        </h2>
        {section.system === "callsling" && <CheckNow />}
      </div>
      <ul className="divide-y divide-zinc-100">
        {section.rows.map((row) => (
          <HealthRowItem key={row.key} label={row.label} result={row.result} />
        ))}
      </ul>
    </section>
  );
}

// Runs the checks on the spot, says what it did, and re-reads Health (#100).
function CheckNow() {
  const queryClient = useQueryClient();
  const check = useMutation({
    mutationFn: checkNow,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.health }),
        queryClient.invalidateQueries({ queryKey: queryKeys.healthChanges }),
      ]),
  });

  return (
    <div className="flex max-w-sm flex-col items-end gap-1.5 text-right">
      <button
        type="button"
        onClick={() => check.mutate()}
        disabled={check.isPending}
        className="shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
      >
        {check.isPending ? "Checking…" : "Check now"}
      </button>
      {check.isSuccess && (
        <p role="status" className="text-xs text-zinc-500">
          {localTimesIn(check.data, when)}
        </p>
      )}
      {check.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorMessage(check.error)}
        </p>
      )}
    </div>
  );
}

function HealthRowItem({ label, result }: { label: string; result: HealthRow | null }) {
  return (
    <li className="flex gap-3 px-5 py-4" aria-label={label}>
      <StatusIcon status={result?.status ?? null} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{label}</p>
        {result ? (
          <>
            {result.message && (
              <p
                className={cn(
                  "mt-0.5 text-sm break-words",
                  result.status === "failed" ? "text-red-700" : "text-zinc-500",
                )}
              >
                {localTimesIn(result.message, when)}
              </p>
            )}
            <p className="mt-1 text-xs text-zinc-400">
              Checked {when(result.checked_at)}
              {result.failing_since && (
                <span className="font-medium text-red-700">
                  {" "}
                  · Failing since {when(result.failing_since)}
                </span>
              )}
              {result.retry_at && <> · Retries after {when(result.retry_at)}</>}
            </p>
          </>
        ) : (
          <p className="mt-0.5 text-sm text-zinc-400">Not checked yet.</p>
        )}
      </div>
    </li>
  );
}

const STATUS_NAMES: Record<HealthStatus, string> = {
  ok: "OK",
  failed: "Failed",
  warn: "Needs attention",
  info: "Information",
  "not-reached": "Not reached",
};

function StatusIcon({ status }: { status: HealthStatus | null }) {
  const shared = "mt-0.5 size-5 shrink-0";
  switch (status) {
    case "ok":
      return <CircleCheck className={cn(shared, "text-emerald-600")} aria-label="OK" />;
    case "failed":
      return <CircleX className={cn(shared, "text-red-600")} aria-label="Failed" />;
    case "warn":
      return (
        <TriangleAlert className={cn(shared, "text-amber-500")} aria-label="Needs attention" />
      );
    case "info":
      return <Info className={cn(shared, "text-sky-600")} aria-label="Information" />;
    case "not-reached":
      return <CircleMinus className={cn(shared, "text-zinc-400")} aria-label="Not reached" />;
    case null:
      return <CircleDashed className={cn(shared, "text-zinc-300")} aria-label="Not checked yet" />;
  }
}

function RecentChanges() {
  const [limit, setLimit] = useState(CHANGES_PAGE);
  const changes = useHealthChanges(limit);

  let body;
  if (!changes.data && changes.error) body = <LoadError message={errorMessage(changes.error)} />;
  else if (!changes.data) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else if (changes.data.changes.length === 0)
    body = <p className="text-sm text-zinc-500">No changes yet.</p>;
  else
    body = (
      <>
        {changes.error && <LoadError message={errorMessage(changes.error)} stale />}
        <ol className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {changes.data.changes.map((change) => (
            <ChangeItem key={change.id} change={change} />
          ))}
        </ol>
        {changes.data.more && (
          <button
            type="button"
            onClick={() => setLimit(limit + CHANGES_PAGE)}
            disabled={changes.isFetching}
            className="mt-3 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
          >
            Show more
          </button>
        )}
      </>
    );

  return (
    <section
      aria-labelledby="health-changes"
      className="rounded-xl border border-zinc-200 bg-white p-5"
    >
      <h2 id="health-changes" className="font-semibold tracking-tight">
        Recent changes
      </h2>
      <p className="mt-1 mb-4 text-sm text-zinc-500">
        Every time a row's status changed, newest first. Kept forever.
      </p>
      {body}
    </section>
  );
}

function ChangeItem({ change }: { change: HealthChange }) {
  return (
    <li className="flex gap-3 px-4 py-3">
      <StatusIcon status={change.to_status} />
      <div className="min-w-0 flex-1 text-sm">
        <p>
          <span className="font-medium">{healthRowLabel(change.system, change.key)}</span>{" "}
          <span className="text-zinc-500">
            {change.from_status ? `${STATUS_NAMES[change.from_status]} → ` : ""}
            {STATUS_NAMES[change.to_status]}
          </span>
        </p>
        {change.message && (
          <p className="mt-0.5 break-words text-zinc-500">{localTimesIn(change.message, when)}</p>
        )}
        <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">{when(change.changed_at)}</p>
      </div>
    </li>
  );
}

function when(iso: string): string {
  return format(new Date(iso), "d MMM, HH:mm:ss");
}
