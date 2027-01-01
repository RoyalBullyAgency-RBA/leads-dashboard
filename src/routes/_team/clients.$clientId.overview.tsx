import { FileText, ChevronRight } from "lucide-react";
import { Verdict } from "@/ui/verdict";
import { Button } from "@/components/ui/button";
import { useClientEditor } from "@/ui/use-client-editor";
import { useMe } from "@/ui/me-context";
import { formatMoment } from "@/lib/time";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { Picker } from "@/ui/period-picker";
import { overview } from "@/functions/overview";
import { rangeSearch } from "@/lib/period";
import { ActionButton } from "@/ui/action";

import { workspaceCache } from "@/lib/workspace-cache";
export const Route = createFileRoute("/_team/clients/$clientId/overview")({
  ...workspaceCache,
  validateSearch: rangeSearch,
  // Switching activity tabs only changes the fragment. The period is part of the loader key.
  shouldReload: ({ cause, location }) => (cause === "stay" && location.hash ? false : undefined),
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps }) => overview({ data: { ...deps, id: params.clientId } }),
  component: Overview,
});

function Overview() {
  const data = Route.useLoaderData();
  const params = Route.useParams();
  const search = Route.useSearch();
  const me = useMe();
  const editor = useClientEditor();
  const loading = useRouterState({
    select: (s) => s.isLoading && s.location.pathname === s.resolvedLocation?.pathname,
  });
  if (!data) return <h1>Client unavailable</h1>;
  return (
    <section className="space-y-4 pb-6">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Picker key={data.period + data.title + data.comparison} data={data} />{" "}
            <Link
              target="_blank"
              rel="noopener noreferrer"
              preload={false}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
              to="/clients/$clientId/leads"
              params={params}
              search={{
                ...search,
                compare: undefined,
                range:
                  search.range ??
                  (search.days || search.start || search.month ? undefined : "this"),
                report: true,
              }}
            >
              <FileText className="size-4" aria-hidden /> Generate report
            </Link>
          </div>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {data.period} UTC {data.comparison && " · Compared with " + data.comparison}
        </p>
      </header>
      {loading && <p role="status">Loading overview…</p>}
      <Metrics data={data} />
      {me.role !== "member" && !data.linked && (
        <div>
          <Button
            variant="outline"
            aria-haspopup="dialog"
            onClick={(e) => editor.open(e.currentTarget, { id: params.clientId, name: data.name })}
          >
            Link companies
          </Button>
        </div>
      )}
      {me.role !== "member" && editor.dialog}
    </section>
  );
}

function Metrics({ data }: { data: NonNullable<Awaited<ReturnType<typeof overview>>> }) {
  const search = Route.useSearch();
  const { current: c, previous: p } = data;
  const params = Route.useParams();
  const navigate = Route.useNavigate();
  const hash = useRouterState({ select: (s) => s.location.hash });
  const tabs = [
    ["inquiries", "Inquiries", "Inquiry"],
    ["unclear", "Unclear", "Unclear"],
    ["spam", "Spam", "Spam"],
    ["total", "All", undefined],
  ] as const;
  const [selected, , category] = tabs.find(([key]) => key === hash) ?? tabs[0];
  if (!data.linked) return <p>No companies linked.</p>;
  if (data.current.coverage === "absent") return <p>No history for this period.</p>;
  const rows = c.recent.filter((row) => !category || row.verdict === category).slice(0, 5);
  const filters = {
    ...search,
    range: search.range ?? (search.days ? undefined : ("this" as const)),
    category,
    all: !category || category === "Spam",
  };
  function select(hash: string) {
    return navigate({ hash, search, replace: true, resetScroll: false, hashScrollIntoView: false });
  }
  const prior = p?.coverage === "absent" ? undefined : p;
  const changes = prior
    ? (["inquiries", "unclear", "spam", "other"] as const)
        .map((key) => ({
          key,
          before: prior[key],
          after: c[key],
          delta: Math.abs(c[key] - prior[key]),
        }))
        .sort((a, b) => b.delta - a.delta)
    : [];
  const biggest = changes[0];
  const subjects = {
    inquiries: "Inquiries",
    unclear: "Unclear contacts",
    spam: "Spam",
    other: "Other contacts",
  };
  const peak = Math.max(1, ...c.bars, ...(prior?.bars ?? []));
  const lines = [...c.lines];
  for (const row of prior?.lines ?? [])
    if (!lines.some((l) => l.line === row.line && l.source === row.source))
      lines.push({ ...row, count: 0 });
  return (
    <>
      {!c.total && <p>No activity in this period.</p>}
      {c.coverage === "partial" && search.range !== "all" && (
        <p>Partial history for this period.</p>
      )}
      {p && p.coverage !== "full" && (
        <p>{prior ? "Partial history for comparison." : "No history for comparison."}</p>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        <dl className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
          {(
            [
              ["total", "Total contacts"],
              ["inquiries", "Inquiries"],
              ["unclear", "Unclear"],
              ["spam", "Spam"],
            ] as const
          ).map(([key, name]) => {
            const diff = c[key] - (prior?.[key] ?? 0);
            return (
              <div key={key}>
                <dt className="sr-only">{name}</dt>
                <dd className="h-full">
                  <ActionButton
                    className="h-full w-full cursor-pointer bg-card p-4 text-left hover:bg-muted focus-visible:outline-offset-[-3px] aria-pressed:bg-accent aria-pressed:shadow-[inset_0_-3px_0_#0d9488] sm:p-5"
                    aria-pressed={selected === key}
                    onClick={() => select(key)}
                  >
                    <span className="text-sm font-medium">{name}</span>
                    <span
                      className={
                        "my-1 block text-3xl font-semibold tracking-tight tabular-nums " +
                        (key === "inquiries" ? "text-teal-400" : "")
                      }
                    >
                      {c[key]}
                    </span>
                    {prior && (
                      <span
                        className={
                          "block text-xs " +
                          (selected === key ? "text-foreground/70" : "text-muted-foreground")
                        }
                      >
                        {diff ? (diff > 0 ? "+" : "") + diff + " vs " + prior[key] : "Unchanged"}
                      </span>
                    )}
                  </ActionButton>
                </dd>
              </div>
            );
          })}
        </dl>
        <p className="border-t px-4 py-3 text-sm leading-6 text-muted-foreground sm:px-5">
          {biggest && biggest.delta !== changes[1]?.delta && (
            <strong className="font-medium text-foreground">
              {subjects[biggest.key]} {biggest.after > biggest.before ? "rose" : "fell"} from{" "}
              {biggest.before} to {biggest.after}.{" "}
            </strong>
          )}
          {c.inquiries} of {c.total} {c.total === 1 ? "contact" : "contacts"}{" "}
          {c.inquiries === 1 ? "was an inquiry" : "were inquiries"}.
          {c.unclear > 0 &&
            " " +
              c.unclear +
              (c.unclear === 1 ? " contact remains" : " contacts remain") +
              " unclear."}
          {c.other > 0 && " The total includes " + c.other + " classified as Other."}
        </p>
      </div>
      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-5">
          <h2 className="font-semibold">Lead activity</h2>
          <div
            role="tablist"
            aria-label="Lead activity"
            className="flex max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1"
          >
            {tabs.map(([key, label], i) => (
              <ActionButton
                key={key}
                id={"activity-" + key}
                role="tab"
                aria-controls="recent"
                aria-selected={selected === key}
                tabIndex={selected === key ? 0 : -1}
                className="rounded-md px-1.5 py-1 text-xs aria-selected:bg-card aria-selected:shadow-sm sm:px-3 sm:text-sm"
                onClick={() => select(key)}
                onKeyDown={(event) => {
                  const next =
                    event.key === "ArrowLeft"
                      ? (i + 3) % 4
                      : event.key === "ArrowRight"
                        ? (i + 1) % 4
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? 3
                            : null;
                  if (next === null) return;
                  event.preventDefault();
                  const target = (tabs[next] ?? tabs[0])[0];
                  document.getElementById("activity-" + target)?.focus();
                  void select(target);
                }}
              >
                {label} {c[key]}
              </ActionButton>
            ))}
          </div>
        </div>
        <div role="tabpanel" id="recent" aria-labelledby={"activity-" + selected}>
          <div className="hidden grid-cols-[32%_1fr_12rem_1rem] gap-3 border-t bg-muted/40 px-5 py-2 text-xs font-medium text-muted-foreground sm:grid">
            <span>Contact</span>
            <span>Conversation summary</span>
            <span>Latest activity</span>
          </div>
          {!rows.length && <p className="border-t p-5 text-sm">No matching contacts.</p>}
          {rows.map((row) => (
            <Link
              key={row.id}
              preload={false}
              to="/clients/$clientId/leads"
              params={params}
              search={{ ...filters, person: row.id }}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t px-3 py-3 text-sm hover:bg-muted/50 focus-visible:outline-offset-[-3px] sm:grid-cols-[32%_minmax(0,1fr)_12rem_1rem] sm:gap-3 sm:px-5"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className="font-medium">
                  {row.contact.includes(":")
                    ? "Number unavailable"
                    : row.contact.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")}
                </strong>
                {!category && <Verdict value={row.verdict} />}
              </div>
              <span className="col-span-2 line-clamp-2 wrap-anywhere sm:col-span-1">
                {row.summary ?? "No conversation recorded."}
              </span>
              <span className="col-start-2 row-start-1 max-w-36 text-xs sm:col-start-3 sm:max-w-none">
                {/^(outbound|outgoing|sent)$/i.test(row.direction ?? "")
                  ? "Outgoing "
                  : /^(incoming|inbound|received)$/i.test(row.direction ?? "")
                    ? "Incoming "
                    : ""}
                {row.id.startsWith("text:") ? "text" : "call"}
                {row.id.startsWith("call:") && row.status && ` · ${row.status}`}
                <span className="block text-xs text-muted-foreground">
                  {formatMoment(new Date(row.at), "UTC")} UTC
                </span>
              </span>
              <ChevronRight aria-hidden className="hidden size-4 text-muted-foreground sm:block" />
            </Link>
          ))}
        </div>
        <div className="border-t px-5 py-3 text-sm font-medium">
          <Link
            preload={false}
            className="underline"
            to="/clients/$clientId/leads"
            params={params}
            search={filters}
          >
            View all
          </Link>
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Call volume</h2>
          <p className="text-sm">
            {c.calls} {c.calls === 1 ? "call" : "calls"} including repeats{" "}
            {prior && " · " + prior.calls + " previous"}
          </p>
          <div className="mt-6 flex justify-around gap-1">
            {c.bars.map((value, i) => (
              <div key={i} className="flex h-44 items-end gap-1 text-xs">
                {[value, prior?.bars[i]].map((v, j) =>
                  v === undefined ? null : (
                    <div key={j} className="text-center">
                      <span className="sr-only">
                        {j ? "Previous" : "Current"} interval {i + 1}:{" "}
                      </span>
                      {v}
                      <div
                        className={
                          j
                            ? "w-2 sm:w-3 xl:w-4 rounded-t bg-slate-400"
                            : "w-2 sm:w-3 xl:w-4 rounded-t bg-teal-600"
                        }
                        style={{ height: (140 * v) / peak }}
                      />
                    </div>
                  ),
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-between border-t text-xs">
            <span>{data.from}</span>
            <span>{data.through}</span>
          </div>
          <p className="mt-3 text-sm">
            Current{prior ? " · Previous" : ""} across seven equal intervals
          </p>
        </section>
        <section className="rounded-xl border bg-card p-5 wrap-anywhere">
          <h2 className="font-semibold">Inquiries by tracking number</h2>
          {!lines.length && <p>No inquiries.</p>}
          {lines.map((l) => (
            <div className="mt-4" key={JSON.stringify([l.line, l.source])}>
              <div className="flex justify-between">
                <span>{l.line}</span>
                <strong>
                  {l.count}{" "}
                  {prior &&
                    " · " +
                      (prior.lines.find((r) => r.line === l.line && r.source === l.source)?.count ??
                        0) +
                      " previous"}
                </strong>
              </div>
              <p className="text-sm text-muted-foreground">{l.source}</p>
              <div className="mt-1 h-1 rounded bg-muted">
                <div
                  className="h-full rounded bg-teal-600"
                  style={{ width: (100 * l.count) / Math.max(1, c.inquiries) + "%" }}
                />
              </div>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
