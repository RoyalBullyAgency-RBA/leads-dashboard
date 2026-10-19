// PROTOTYPE, throwaway. Variant A, Inbox: the Client view opens on its Messages, to be worked
// through. A filter rail on the left (what to show, which Source), the list in the middle grouped
// under a band per day, and the open Message on the right. Missed calls with no answered call from
// that number since are "Needs a call back", the rail's first entry. Imported calls carry a small
// CSV tag on the row.
import { ExternalLink, FileSpreadsheet, Phone, Radio } from "lucide-react";
import { useMemo, useState } from "react";
import type { Message } from "@/lib/messages";
import { cn } from "@/lib/utils";
import {
  StatusPill,
  dayOf,
  kindOf,
  leadsOf,
  length,
  origin,
  originText,
  phone,
  when,
  type ViewProps,
} from "./shared";

type Show = "callback" | "all" | "missed" | "answered";

export function VariantA({ messages, sourceOf }: ViewProps) {
  const [show, setShow] = useState<Show>("all");
  const [source, setSource] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(messages[0]?.key ?? null);

  const callback = useMemo(() => {
    const keys = new Set<string>();
    for (const lead of leadsOf(messages, sourceOf))
      if (lead.missedSinceAnswer > 0 && kindOf(lead.last) === "missed") keys.add(lead.last.key);
    return keys;
  }, [messages, sourceOf]);

  const sources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of messages) counts.set(sourceOf(m), (counts.get(sourceOf(m)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [messages, sourceOf]);

  const shown = messages.filter(
    (m) =>
      (source === null || sourceOf(m) === source) &&
      (show === "all" ||
        (show === "callback" && callback.has(m.key)) ||
        (show === "missed" && kindOf(m) === "missed") ||
        (show === "answered" && kindOf(m) === "answered")),
  );
  const days: [string, Message[]][] = [];
  for (const m of shown.slice(0, 300)) {
    const day = dayOf(m.at);
    if (days.at(-1)?.[0] === day) days.at(-1)![1].push(m);
    else days.push([day, [m]]);
  }
  const open = messages.find((m) => m.key === openKey) ?? null;

  const showEntry = (key: Show, label: string, count: number, accent?: boolean) => (
    <button
      key={key}
      type="button"
      onClick={() => setShow(key)}
      className={cn(
        "flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-sm",
        show === key ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-200",
      )}
    >
      <span>{label}</span>
      <span
        className={cn(
          "rounded px-1.5 text-xs tabular-nums",
          accent && count > 0 && show !== key ? "bg-rose-600 text-white" : "opacity-70",
        )}
      >
        {count}
      </span>
    </button>
  );

  return (
    <div className="-mx-4 -my-8 flex h-[calc(100vh-9.5rem)] md:-mx-8">
      {/* Rail: grey, so it reads as controls, not content. */}
      <aside className="hidden w-56 shrink-0 overflow-y-auto border-r border-zinc-300 bg-zinc-100 p-3 lg:block">
        <p className="px-2.5 pb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Show
        </p>
        {showEntry("callback", "Needs a call back", callback.size, true)}
        {showEntry("all", "All Messages", messages.length)}
        {showEntry("missed", "Missed", messages.filter((m) => kindOf(m) === "missed").length)}
        {showEntry("answered", "Answered", messages.filter((m) => kindOf(m) === "answered").length)}
        <p className="mt-5 px-2.5 pb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Source
        </p>
        <button
          type="button"
          onClick={() => setSource(null)}
          className={cn(
            "flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-sm",
            source === null ? "bg-white font-medium shadow-sm" : "text-zinc-700 hover:bg-zinc-200",
          )}
        >
          Every Source
        </button>
        {sources.map(([name, count]) => (
          <button
            key={name}
            type="button"
            onClick={() => setSource(name)}
            className={cn(
              "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm",
              source === name
                ? "bg-white font-medium shadow-sm"
                : "text-zinc-700 hover:bg-zinc-200",
            )}
          >
            <span className="truncate">{name}</span>
            <span className="text-xs tabular-nums opacity-70">{count}</span>
          </button>
        ))}
        <p className="mt-6 px-2.5 text-xs leading-relaxed text-zinc-500">
          <FileSpreadsheet className="mr-1 inline size-3.5" aria-hidden />
          CSV marks a call from the import; the rest came in live.
        </p>
      </aside>

      {/* List: white, with a darker band per day so the days separate when scrolling. */}
      <div className="min-w-0 flex-1 overflow-y-auto bg-white">
        {days.length === 0 && (
          <p className="p-10 text-center text-sm text-zinc-500">Nothing to show here.</p>
        )}
        {days.map(([day, list]) => (
          <section key={day}>
            <h3 className="sticky top-0 z-10 border-y border-zinc-300 bg-zinc-200 px-4 py-1.5 text-xs font-semibold text-zinc-700">
              {day} <span className="font-normal text-zinc-500">· {list.length}</span>
            </h3>
            <ul>
              {list.map((m) => (
                <li key={m.key}>
                  <button
                    type="button"
                    onClick={() => setOpenKey(m.key)}
                    className={cn(
                      "flex w-full items-center gap-3 border-b border-l-4 border-b-zinc-100 px-4 py-2.5 text-left text-sm",
                      kindOf(m) === "missed" ? "border-l-rose-500" : "border-l-transparent",
                      openKey === m.key ? "bg-sky-50" : "hover:bg-zinc-50",
                    )}
                  >
                    <Phone className="size-4 shrink-0 text-zinc-400" aria-hidden />
                    <span className="w-32 shrink-0 font-medium tabular-nums">
                      {phone(m.callerNumber)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-zinc-600">{sourceOf(m)}</span>
                    {callback.has(m.key) && (
                      <span className="hidden rounded bg-rose-600 px-1.5 py-0.5 text-xs font-medium text-white sm:inline">
                        Call back
                      </span>
                    )}
                    {origin(m) === "imported" && (
                      <span className="rounded border border-zinc-300 px-1 text-[10px] font-semibold text-zinc-500">
                        CSV
                      </span>
                    )}
                    <span className="w-16 shrink-0 text-right text-xs tabular-nums text-zinc-500">
                      {when(m).split(", ").at(-1)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {shown.length > 300 && (
          <p className="p-4 text-center text-xs text-zinc-500">
            Showing the newest 300 of {shown.length}.
          </p>
        )}
      </div>

      {/* Reading pane: its own tinted header, so it reads as the thing you're looking at. */}
      <aside className="hidden w-96 shrink-0 overflow-y-auto border-l border-zinc-300 bg-zinc-50 xl:block">
        {open ? (
          <MessagePane message={open} source={sourceOf(open)} messages={messages} />
        ) : (
          <p className="p-6 text-sm text-zinc-500">Pick a Message.</p>
        )}
      </aside>
    </div>
  );
}

function MessagePane({
  message,
  source,
  messages,
}: {
  message: Message;
  source: string;
  messages: Message[];
}) {
  const same = messages.filter((m) => m.callerNumber && m.callerNumber === message.callerNumber);
  return (
    <div>
      <div className="border-b border-zinc-300 bg-zinc-800 px-5 py-4 text-white">
        <p className="text-xs uppercase tracking-wide text-zinc-400">Call</p>
        <p className="mt-0.5 text-lg font-semibold tabular-nums">{phone(message.callerNumber)}</p>
        <p className="text-sm text-zinc-300">{when(message)} Central</p>
      </div>
      <dl className="space-y-3 p-5 text-sm">
        <Row label="Status">
          <StatusPill message={message} />
        </Row>
        <Row label="Length">{length(message) || "None"}</Row>
        <Row label="Source">{source}</Row>
        <Row label="Called">{phone(message.trackingNumber)}</Row>
        <Row label="CallSling company">{message.company.name}</Row>
        <Row label="Came from">
          <span className="inline-flex items-center gap-1">
            {origin(message) === "imported" ? (
              <FileSpreadsheet className="size-3.5" aria-hidden />
            ) : (
              <Radio className="size-3.5" aria-hidden />
            )}
            {originText(message)}
          </span>
        </Row>
      </dl>
      {message.recordingUrl && (
        <a
          href={message.recordingUrl}
          target="_blank"
          rel="noreferrer"
          className="mx-5 inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        >
          Recording in CallSling <ExternalLink className="size-3.5" aria-hidden />
        </a>
      )}
      <div className="mt-6 border-t border-zinc-300 p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
          This number's Messages ({same.length})
        </p>
        <ul className="mt-2 space-y-1.5 text-sm">
          {same.slice(0, 12).map((m) => (
            <li key={m.key} className="flex items-center justify-between gap-2">
              <span className={cn("tabular-nums", m.key === message.key && "font-semibold")}>
                {when(m)}
              </span>
              <StatusPill message={m} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-2">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
