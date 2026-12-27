import { useEffect, useRef, useState } from "react";
import { ActionButton } from "@/ui/action";
import { showError } from "@/lib/show-error";
import { createFileRoute, Link, useHydrated, useRouterState } from "@tanstack/react-router";
import { leads, periodSearch } from "@/functions/leads";
import { PageHeader } from "@/ui/page";

export const Route = createFileRoute("/_team/clients/$clientId/leads")({
  validateSearch: periodSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps }) => leads({ data: { ...deps, id: params.clientId } }),
  component: Leads,
});
function Leads() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const loading = useRouterState({ select: (s) => s.isLoading });
  const page = search.page ?? 0;
  if (!data)
    return (
      <PageHeader title="Client unavailable" description="Check the link or contact your team." />
    );
  return (
    <section>
      <div className="mb-6 font-semibold">{data.name}</div>
      <PageHeader
        title="Leads"
        description={
          <>
            {data.period} UTC ·{" "}
            <span>
              {data.count} {data.count === 1 ? "conversation" : "conversations"}
            </span>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
        Last
        {([7, 30, 60] as const).map((days) => (
          <Link
            key={days}
            to="."
            search={{ ...search, days, page: 0 }}
            className={
              (search.days ?? 60) === days ? "font-semibold underline" : "text-muted-foreground"
            }
          >
            {days} days
          </Link>
        ))}
        <Link
          className="ml-auto underline"
          to="."
          search={{ ...search, page: 0, all: !search.all }}
        >
          {search.all ? "Hide" : "Show"} Spam and Other
        </Link>
      </div>
      <Filters sources={data.sources} />
      {loading && <p role="status">Loading conversations…</p>}
      {!data.rows.length ? (
        <p role="status">
          {!data.total
            ? "No conversations in this period."
            : search.q || search.category || search.activity || search.source
              ? "No conversations match these filters."
              : !data.count
                ? "All conversations are hidden by the Spam and Other filter."
                : "No more conversations."}
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card text-sm">
          <div className="hidden grid-cols-[1fr_1.6fr_1fr] gap-4 p-4 text-xs text-muted-foreground md:grid">
            <span>Contact</span>
            <span>Conversation summary</span>
            <span>Latest activity</span>
          </div>
          {data.rows.map((row) => {
            const known = !row.contact.includes(":");
            const phone = known
              ? row.contact.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")
              : "Number unavailable";
            const text = row.event_id.startsWith("text:");
            const way = row.outgoing
              ? "Outgoing "
              : /^(incoming|inbound|received)$/i.test(row.direction ?? "")
                ? "Incoming "
                : "";
            return (
              <article
                key={row.contact}
                className="grid gap-3 border-t p-4 wrap-anywhere md:grid-cols-[1fr_1.6fr_1fr] md:gap-4"
              >
                <div>
                  <strong>
                    {row.verdict === "Inquiry"
                      ? "Service request"
                      : known
                        ? "Contact"
                        : text
                          ? "Unknown sender"
                          : "Unknown caller"}
                  </strong>{" "}
                  <span className="rounded-full bg-muted px-2 py-1 text-xs">{row.verdict}</span>
                  <p className="mt-1 text-xs text-muted-foreground">{phone}</p>
                </div>
                <p>{row.summary ?? "No conversation recorded."}</p>
                <div>
                  {way}
                  {text ? "text" : "call"}
                  {row.status && " · " + row.status}
                  <p className="mt-1 text-xs text-muted-foreground">{row.time}</p>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <div className="mt-4 flex justify-between text-sm underline">
        {page > 0 && (
          <Link to="." search={{ ...search, page: page - 1 }}>
            Previous
          </Link>
        )}
        {(page + 1) * 25 < data.count && (
          <Link to="." search={{ ...search, page: page + 1 }}>
            Next
          </Link>
        )}
      </div>
    </section>
  );
}

function Filters({ sources }: { sources: string[] }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const ready = useHydrated();
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current && timer.current === undefined) input.current.value = search.q ?? "";
  }, [search.q]);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    function close(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  function change(patch: Partial<typeof search>) {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    return navigate({
      search: (prev) => ({
        ...prev,
        page: 0,
        q: input.current?.value.trim() || undefined,
        ...patch,
      }),
    });
  }
  const chips = (
    [
      ["category", search.category],
      ["activity", search.activity],
      ["source", search.source],
      ["all", search.all ? "Including hidden" : undefined],
    ] as const
  ).filter(([, label]) => label);
  const reset = () =>
    change({ category: undefined, activity: undefined, source: undefined, all: undefined });
  const options = ["Calls", "Texts", "Missed calls", "Recordings"] as const;
  return (
    <div className="relative mb-2 rounded-xl border bg-card p-3 text-sm">
      <div className="flex gap-2">
        <input
          ref={input}
          disabled={!ready}
          type="search"
          aria-label="Search conversations"
          placeholder="Search conversations"
          maxLength={200}
          defaultValue={search.q}
          className="min-w-0 flex-1 rounded-lg border px-3 py-2"
          onChange={(event) => {
            window.clearTimeout(timer.current);
            if (!event.currentTarget.value) void change({}).catch(showError);
            else timer.current = window.setTimeout(() => void change({}).catch(showError), 250);
          }}
        />
        <ActionButton
          type="button"
          ref={toggle}
          aria-expanded={open}
          className="rounded-lg border px-3 font-medium"
          onClick={() => setOpen(!open)}
        >
          Filters{chips.length > 0 && " " + chips.length}
        </ActionButton>
      </div>
      {chips.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          {chips.map(([key, label]) => (
            <ActionButton
              type="button"
              key={key}
              className="rounded-md bg-muted px-2 py-1"
              aria-label={"Remove " + label}
              onClick={() => change({ [key]: undefined })}
            >
              {label} ×
            </ActionButton>
          ))}
          <ActionButton type="button" onClick={reset}>
            Clear filters
          </ActionButton>
        </div>
      )}
      {open && (
        <div className="absolute right-0 top-full z-10 grid w-96 max-w-full gap-4 rounded-xl border bg-card p-4 shadow-lg">
          <fieldset>
            <legend className="mb-2 text-xs text-muted-foreground">Classification</legend>
            <div className="flex flex-wrap justify-between rounded-lg bg-muted p-1">
              {([undefined, "Inquiry", "Unclear", "Spam", "Other"] as const).map((category) => (
                <ActionButton
                  type="button"
                  key={category ?? "All"}
                  aria-pressed={search.category === category}
                  className="rounded-md p-1 aria-pressed:bg-card"
                  onClick={() => change({ category })}
                >
                  {category === "Inquiry" ? "Inquiries" : (category ?? "All")}
                </ActionButton>
              ))}
            </div>
          </fieldset>
          <label>
            Activity
            <select
              className="mt-1 block w-full rounded-lg border bg-background p-2"
              value={search.activity ?? ""}
              onChange={(event) =>
                void change({
                  activity: options.find((option) => option === event.target.value),
                }).catch(showError)
              }
            >
              <option value="">All activity</option>
              {options.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <label>
            Source
            <select
              className="mt-1 block w-full rounded-lg border bg-background p-2"
              value={search.source ?? ""}
              onChange={(event) =>
                void change({ source: event.target.value || undefined }).catch(showError)
              }
            >
              <option value="">All sources</option>
              {sources.map((source) => (
                <option key={source}>{source}</option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              key={String(!!search.all)}
              defaultChecked={!!search.all}
              onChange={(event) => void change({ all: event.target.checked }).catch(showError)}
            />{" "}
            Show hidden, including spam
          </label>
          <ActionButton type="button" className="border-t pt-3 text-left" onClick={reset}>
            Reset filters
          </ActionButton>
        </div>
      )}
    </div>
  );
}
