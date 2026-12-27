import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { overview } from "@/functions/overview";
import { rangeSearch } from "@/lib/period";
import { ActionButton, ActionForm } from "@/ui/action";

export const Route = createFileRoute("/_team/clients/$clientId/overview")({
  validateSearch: rangeSearch,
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
  if (!data.linked) return <p>No companies linked.</p>;
  if (data.current.coverage === "absent") return <p>No history for this period.</p>;
  const { current: c, previous: p } = data;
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
              <div className="p-5" key={key}>
                <dt className="font-medium">{name}</dt>
                <dd className="my-2 text-3xl font-semibold">{c[key]}</dd>
                {prior && (
                  <dd className="text-sm text-muted-foreground">
                    {diff ? (diff > 0 ? "+" : "") + diff + " vs " + prior[key] : "Unchanged"}
                  </dd>
                )}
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
