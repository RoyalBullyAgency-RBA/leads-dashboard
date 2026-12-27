import { formatMoment } from "@/lib/time";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { overview } from "@/functions/overview";
import { rangeSearch } from "@/lib/period";
import { ActionButton, ActionForm } from "@/ui/action";

export const Route = createFileRoute("/_team/clients/$clientId/overview")({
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
  const loading = useRouterState({ select: (s) => s.isLoading });
  if (!data) return <h1>Client unavailable</h1>;
  return (
    <section className="space-y-6">
      <div className="font-semibold">
        {data.name}{" "}
        <Link
          className="ml-4 underline"
          to="/clients/$clientId/leads"
          params={params}
          search={{ ...search, range: search.range ?? (search.days ? undefined : "this") }}
        >
          Leads
        </Link>
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Overview</h1>
          <p className="text-sm text-muted-foreground">
            {data.period} UTC {data.comparison && " · Compared with " + data.comparison}
          </p>
        </div>
        <Picker key={data.period + data.title + data.comparison} data={data} />
      </div>
      {loading && <p role="status">Loading overview…</p>}
      <Metrics data={data} />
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
      <div className="rounded-xl border bg-card">
        <dl className="grid grid-cols-2 divide-x sm:grid-cols-4">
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
                    className="h-full w-full cursor-pointer p-5 text-left hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:inset-ring-2 aria-pressed:inset-ring-primary"
                    aria-label={name}
                    aria-describedby={`metric-${key}`}
                    aria-pressed={selected === key}
                    onClick={() => select(key)}
                  >
                    <span className="font-medium">{name}</span>
                    <span id={`metric-${key}`}>
                      <span className="my-2 block text-3xl font-semibold">{c[key]}</span>
                      {prior && (
                        <span className="block text-sm text-muted-foreground">
                          {diff ? (diff > 0 ? "+" : "") + diff + " vs " + prior[key] : "Unchanged"}
                        </span>
                      )}
                    </span>
                  </ActionButton>
                </dd>
              </div>
            );
          })}
        </dl>
        <p className="border-t p-4 text-sm">
          {c.inquiries} of {c.total} contacts were inquiries. Unclear contacts: {c.unclear}. The
          total includes {c.other} classified as Other.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Call volume</h2>
          <p className="text-sm">
            {c.calls} {c.calls === 1 ? "call" : "calls"} including repeats{" "}
            {prior && " · " + prior.calls + " previous"}
          </p>
          <div className="mt-6 flex justify-around">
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
                        className={j ? "w-4 rounded-t bg-slate-400" : "w-4 rounded-t bg-teal-600"}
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
        <section className="rounded-xl border bg-card p-5">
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
      <section className="rounded-xl border bg-card p-5">
        <div className="flex justify-between">
          <h2 className="font-semibold">Lead activity</h2>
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
        <div role="tablist" aria-label="Lead activity" className="mt-3 flex flex-wrap gap-2">
          {tabs.map(([key, label], i) => (
            <ActionButton
              key={key}
              id={"activity-" + key}
              role="tab"
              aria-controls="recent"
              aria-selected={selected === key}
              tabIndex={selected === key ? 0 : -1}
              className="rounded-lg px-3 py-2 text-sm aria-selected:bg-primary aria-selected:text-primary-foreground"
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
        <div
          role="tabpanel"
          id="recent"
          aria-labelledby={"activity-" + selected}
          className="mt-3 divide-y"
        >
          {!rows.length && <p>No matching contacts.</p>}
          {rows.map((row) => (
            <Link
              key={row.id}
              preload={false}
              to="/clients/$clientId/leads"
              params={params}
              search={{ ...filters, person: row.id }}
              className="flex flex-wrap items-center gap-3 py-4 hover:underline"
            >
              <strong>
                {row.contact.includes(":")
                  ? "Number unavailable"
                  : row.contact.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")}
              </strong>
              <span>{row.verdict}</span>
              <span className="flex-1 basis-48 wrap-anywhere">
                {row.summary ?? "No conversation recorded."}
              </span>
              <span>
                {/^(outbound|outgoing|sent)$/i.test(row.direction ?? "")
                  ? "Outgoing "
                  : /^(incoming|inbound|received)$/i.test(row.direction ?? "")
                    ? "Incoming "
                    : ""}
                {row.id.startsWith("text:") ? "text" : "call"}
              </span>
              <span className="ml-auto text-sm text-muted-foreground">
                {formatMoment(new Date(row.at), "UTC")} UTC
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

function Picker({ data }: { data: NonNullable<Awaited<ReturnType<typeof overview>>> }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(data.from);
  const [end, setEnd] = useState(data.through);
  const [month, setMonth] = useState(data.calendar);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const common = { compare: search.compare, end: search.start ? undefined : search.end };
  return (
    <div className="relative">
      <ActionButton
        className="rounded-lg border px-4 py-2"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {data.title}
      </ActionButton>
      {open && (
        <div className="absolute right-0 z-10 grid w-72 gap-3 rounded-xl border bg-popover p-4 text-sm shadow-lg">
          {(
            [
              ["this", "This month"],
              ["last", "Last month"],
              ["all", "All time"],
            ] as const
          ).map(([range, title]) => (
            <Link key={range} to="." preload={false} search={{ ...common, range }}>
              {title}
            </Link>
          ))}
          <ActionForm
            className="grid gap-2 border-y py-3"
            onSubmit={() => navigate({ search: { start, end, compare: search.compare } })}
          >
            Custom date range
            <label>
              From{" "}
              <input
                required
                type="date"
                value={start}
                max={end}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              To{" "}
              <input
                required
                type="date"
                value={end}
                min={start}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
            <ActionButton className="rounded bg-primary p-2 text-primary-foreground">
              Show this range
            </ActionButton>
          </ActionForm>
          <ActionForm
            className="grid gap-2"
            onSubmit={() => navigate({ search: { month, compare: search.compare } })}
          >
            <label>
              Custom month{" "}
              <input
                required
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
            </label>
            <ActionButton className="rounded border p-2">Show month</ActionButton>
          </ActionForm>
          <Link to="." search={{ ...search, compare: search.compare === false }}>
            {search.compare === false ? "Enable" : "Disable"} comparison
          </Link>
        </div>
      )}
    </div>
  );
}
