import { overview } from "@/functions/overview";
import { z } from "zod";
import { rangeSearch } from "@/lib/period";
import { Brief } from "@/ui/brief";
const reportSearch = periodSearch.extend({ report: z.boolean().optional().catch(undefined) });
import { CallEvidence } from "@/ui/call-evidence";
import { useQuery } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { contactHistory } from "@/functions/leads";
import { useSyncExternalStore, useEffect, useRef, useState } from "react";
import { ActionButton } from "@/ui/action";
import { showError } from "@/lib/show-error";
import { createFileRoute, Link, useHydrated, useRouterState } from "@tanstack/react-router";
import { leads, periodSearch } from "@/functions/leads";
import { PageHeader } from "@/ui/page";

export const Route = createFileRoute("/_team/clients/$clientId/leads")({
  validateSearch: reportSearch.extend({ person: periodSearch.shape.q }),
  loaderDeps: ({ search }) => reportSearch.parse(search),
  shouldReload: ({ cause }) => cause !== "stay",
  loader: async ({ params, deps }) => {
    const id = params.clientId;
    const period = {
      ...rangeSearch.parse(deps),
      compare: undefined,
      range: deps.range ?? (deps.days || deps.start || deps.month ? undefined : ("this" as const)),
    };
    const [data, report] = await Promise.all([
      leads({
        data: deps.report
          ? { ...period, id, all: true, category: deps.category, page: deps.page }
          : { ...deps, id },
      }),
      deps.report ? overview({ data: { ...period, id } }) : null,
    ]);
    if (!data || (deps.report && !report)) return null;
    return { ...data, report, periodInput: period };
  },
  component: Leads,
});
function Leads() {
  const { clientId } = Route.useParams();
  const data = Route.useLoaderData();
  const { person, ...search } = Route.useSearch();
  const navigate = Route.useNavigate();
  const selected = data?.rows.find((row) => row.event_id === person);
  const opener = useRef<HTMLAnchorElement | null>(null);
  const restore = () => opener.current?.focus({ preventScroll: true });
  useEffect(() => {
    if (!person) restore();
  }, [person]);
  const loading = useRouterState({ select: (s) => s.isLoading });
  const page = search.page ?? 0;
  if (!data)
    return (
      <PageHeader title="Client unavailable" description="Check the link or contact your team." />
    );
  return (
    <section>
      <div className="mb-6 font-semibold">
        {data.name}{" "}
        <Link
          className="ml-4 underline"
          to="/clients/$clientId/overview"
          params={{ clientId }}
          search={{ end: search.end }}
        >
          Overview
        </Link>
      </div>
      <PageHeader
        title={data.report ? "Client report" : "Leads"}
        description={
          <>
            {data.period} UTC ·{" "}
            <span>
              {data.count} {data.count === 1 ? "conversation" : "conversations"}
            </span>
          </>
        }
      />
      {data.report ? (
        <div className="mb-6 space-y-4">
          <Brief id={clientId} summary={data.report} period={data.periodInput} />
          <nav aria-label="Report categories" className="flex flex-wrap gap-4">
            {([undefined, "Inquiry", "Spam", "Other", "Unclear"] as const).map((category) => (
              <Link
                key={category ?? "all"}
                to="."
                className="rounded-lg border px-3 py-2 aria-[current=true]:bg-teal-800 aria-[current=true]:text-white"
                aria-current={search.category === category ? "true" : undefined}
                search={{ ...data.periodInput, report: true, category }}
              >
                {category ?? "All"} ·{" "}
                {
                  data.report?.current[
                    category === "Inquiry"
                      ? "inquiries"
                      : category === "Spam"
                        ? "spam"
                        : category === "Other"
                          ? "other"
                          : category === "Unclear"
                            ? "unclear"
                            : "total"
                  ]
                }
              </Link>
            ))}
          </nav>
        </div>
      ) : (
        <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
          Last
          {([7, 30, 60] as const).map((days) => (
            <Link
              key={days}
              to="."
              search={{
                ...search,
                days,
                range: undefined,
                month: undefined,
                start: undefined,
                page: 0,
              }}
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
      )}
      {person && !selected && <p role="status">Conversation unavailable.</p>}
      <div className="grid gap-4 min-[1400px]:h-[max(24rem,calc(100dvh-19rem))] min-[1400px]:grid-cols-[3fr_2fr]">
        <div className="flex min-h-0 min-w-0 flex-col">
          {!data.report && <Filters sources={data.sources} />}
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
            <div className="overflow-y-auto rounded-xl border bg-card text-sm">
              <div className="hidden grid-cols-[1fr_1.6fr_1fr] gap-4 p-4 text-xs text-muted-foreground md:grid">
                <span>Contact</span>
                <span>Conversation summary</span>
                <span>Latest activity</span>
              </div>
              {data.rows.map((row) => {
                const known = !row.contact.includes(":");
                const phone = phoneLabel(row.contact);
                const text = row.event_id.startsWith("text:");
                const way = row.outgoing
                  ? "Outgoing "
                  : /^(incoming|inbound|received)$/i.test(row.direction ?? "")
                    ? "Incoming "
                    : "";
                return (
                  <article key={row.contact}>
                    <Link
                      to="."
                      search={{ ...search, person: row.event_id }}
                      replace={!!person}
                      resetScroll={false}
                      preload={false}
                      onClick={(event) => {
                        opener.current = event.currentTarget;
                      }}
                      data-selected={selected === row}
                      className="grid hover:bg-muted data-[selected=true]:bg-teal-500/10 focus-visible:outline-offset-[-3px] gap-3 border-t p-4 wrap-anywhere md:grid-cols-[1fr_1.6fr_1fr] md:gap-4"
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
                        <span className="rounded-full bg-muted px-2 py-1 text-xs">
                          {row.verdict}
                        </span>
                        <p className="mt-1 text-xs text-foreground">{phone}</p>
                      </div>
                      <p>{row.summary ?? "No conversation recorded."}</p>
                      <div>
                        {way}
                        {text ? "text" : "call"}
                        {row.status && " · " + row.status}
                        <p className="mt-1 text-xs text-foreground">{row.time}</p>
                      </div>
                    </Link>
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
        </div>
        {!selected && data.rows.length > 0 && (
          <p className="hidden place-items-center rounded-xl border bg-card text-sm text-muted-foreground min-[1400px]:grid">
            Select a conversation to see its history.
          </p>
        )}
        {selected && (
          <History
            key={selected.event_id}
            row={selected}
            until={data.until}
            restore={restore}
            close={() => navigate({ search, replace: true, resetScroll: false })}
          />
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
        person: undefined,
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
function History({
  row,
  until,
  close,
  restore,
}: {
  row: NonNullable<Awaited<ReturnType<typeof leads>>>["rows"][number];
  until: string;
  close: () => Promise<void>;
  restore: () => void;
}) {
  const { clientId } = Route.useParams();
  const active = useRef<HTMLAudioElement>(null);
  const data = { workspace: clientId, anchor: row.event_id, person: row.contact, until_at: until };
  const query = useQuery({
    queryKey: ["history", data],
    queryFn: () => contactHistory({ data }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const narrow = useSyncExternalStore(subscribe, isNarrow, () => false);
  const content = (
    <>
      <div className="border-b p-5">
        <div className="flex items-center justify-between pr-6">
          <h2 className="text-lg font-semibold">{phoneLabel(row.contact)}</h2>
          <span>{row.verdict}</span>
        </div>
        <p className="text-muted-foreground">{row.source}</p>
        <p className="mt-3 text-xs text-muted-foreground">Conversation summary</p>
        <p className="mt-1">{row.summary ?? "No conversation recorded."}</p>
      </div>
      <div
        className="min-h-0 overflow-y-auto overscroll-contain p-5"

        role="region"
        aria-label="Conversation timeline"
      >
        <p className="mb-4 text-center text-xs text-muted-foreground">
          Latest 100 events through period end · UTC
        </p>
        {query.isPending ? (
          <p role="status">Loading history…</p>
        ) : query.isError ? (
          <ActionButton type="button" onClick={() => query.refetch()}>
            History failed to load. Try again
          </ActionButton>
        ) : !query.data ? (
          <p>Conversation unavailable.</p>
        ) : (
          <ol className="space-y-4">
            {query.data.map((event) => {
              const outgoing = /^(outbound|outgoing|sent)$/i.test(event.direction ?? "");
              const way = outgoing
                ? "Outgoing"
                : /^(incoming|inbound|received)$/i.test(event.direction ?? "")
                  ? "Incoming"
                  : "Unknown direction ·";
              const text = event.event_id.startsWith("text:");
              const seconds =
                event.duration && /^\d{1,9}$/.test(event.duration) ? Number(event.duration) : null;
              return (
                <li key={event.event_id} className={outgoing ? "text-right" : ""}>
                  <div
                    className={
                      "inline-block max-w-[90%] rounded-2xl border px-4 py-2 text-left whitespace-pre-wrap " +
                      (outgoing ? "rounded-br-sm bg-teal-500/10" : "rounded-bl-sm")
                    }
                  >
                    {text ? (
                      event.message_body?.trim() || "Text unavailable"
                    ) : (
                      <>
                        {way} call · {event.status || "Status unknown"} ·{" "}
                        {seconds === null
                          ? "Duration unknown"
                          : Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")}
                        <CallEvidence event={event} workspace={clientId} active={active} />
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-foreground">
                    {text && way + " text · "}
                    {event.time} · {event.source}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </>
  );
  return narrow ? (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) void close().catch(showError);
      }}
    >
      <SheetContent
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restore();
        }}
        className="flex w-full flex-col gap-0 p-0 text-sm wrap-anywhere sm:max-w-lg"
      >
        <SheetTitle className="sr-only">Contact history</SheetTitle>
        {content}
      </SheetContent>
    </Sheet>
  ) : (
    <aside
      aria-label="Contact history"
      className="relative flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card text-sm wrap-anywhere"
    >
      <ActionButton
        type="button"
        aria-label="Close history"
        className="absolute top-5 right-3 size-6"
        onClick={close}
      >
        ×
      </ActionButton>
      {content}
    </aside>
  );
}
function isNarrow() {
  return window.matchMedia("(width < 1400px)").matches;
}
function subscribe(update: () => void) {
  const media = window.matchMedia("(width < 1400px)");
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
function phoneLabel(contact: string) {
  return contact.includes(":")
    ? "Number unavailable"
    : contact.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");
}
