// A Client's Activity (#174, stories 14, 15 and 55 to 59): every call and text of the last 30 days
// across every connection it has (today CallSling's), by Central day, newest first. It narrows by
// Channel, by side and by the Source shared with Leads, and a Message opens its Lead's thread. How
// it looks is #174's starting point until its prototype pass settles it. Read-only.
import { MessageSquareText, Phone } from "lucide-react";
import { KindPill, Panel, SourcePicker } from "@/components/client-leads";
import {
  PERIOD_DAYS,
  filterActivity,
  type ActivityItem,
  type ClientLeads,
  type Side,
} from "@/lib/leads";
import { formatDuration, formatPhone, type Message } from "@/lib/messages";
import { cn } from "@/lib/utils";

export type ActivityFilters = {
  channel?: Message["channel"] | undefined;
  from?: Side | undefined;
};

const TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "numeric",
  minute: "2-digit",
});

export function ClientActivityView({
  view,
  source,
  filters,
  onSource,
  onFilters,
  onOpen,
}: {
  view: ClientLeads;
  source: string | undefined;
  filters: ActivityFilters;
  onSource: (source: string | undefined) => void;
  onFilters: (filters: ActivityFilters) => void;
  onOpen: (leadKey: string) => void;
}) {
  const days = filterActivity(view.activity, { channel: filters.channel, side: filters.from });
  return (
    <div className="flex flex-col items-start gap-6 lg:flex-row">
      <section
        aria-label="Activity"
        className="w-full min-w-0 flex-1 overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm"
      >
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-zinc-200 bg-zinc-50 px-5 py-3">
          <h2 className="mr-auto font-semibold tracking-tight">
            Every call and text, the last {PERIOD_DAYS} days
          </h2>
          <Toggle
            label="Channel"
            value={filters.channel}
            options={[
              [undefined, "All"],
              ["call", "Calls"],
              ["text", "Texts"],
            ]}
            onChange={(channel) => onFilters({ ...filters, channel })}
          />
          <Toggle
            label="From"
            value={filters.from}
            options={[
              [undefined, "Anyone"],
              ["person", "The person"],
              ["client", "The Client"],
            ]}
            onChange={(from) => onFilters({ ...filters, from })}
          />
        </header>
        {days.map((day) => (
          <div key={day.label}>
            <h3 className="border-y border-zinc-200 bg-zinc-100 px-5 py-1.5 text-xs font-semibold text-zinc-700">
              {day.label} <span className="font-normal text-zinc-500">· {day.items.length}</span>
            </h3>
            <ul className="divide-y divide-zinc-100">
              {day.items.map((item) => (
                <ActivityRow
                  key={item.message.key}
                  item={item}
                  phoneNumber={
                    item.leadKey ? (view.byKey.get(item.leadKey)?.phoneNumber ?? null) : null
                  }
                  onOpen={onOpen}
                />
              ))}
            </ul>
          </div>
        ))}
        {days.length === 0 && (
          <p className="p-8 text-center text-sm text-zinc-500">
            {view.activity.length === 0
              ? `Nothing came in the last ${PERIOD_DAYS} days.`
              : "Nothing here."}
          </p>
        )}
      </section>
      <div className="w-full lg:w-80 lg:shrink-0">
        <Panel title="Calls and texts by Source" note={`Last ${PERIOD_DAYS} days`}>
          <SourcePicker view={view} source={source} onSource={onSource} by="messages" />
        </Panel>
      </div>
    </div>
  );
}

function ActivityRow({
  item,
  phoneNumber,
  onOpen,
}: {
  item: ActivityItem;
  phoneNumber: string | null;
  onOpen: (leadKey: string) => void;
}) {
  const { message, side, leadKey, source } = item;
  const Icon = message.channel === "text" ? MessageSquareText : Phone;
  const content = (
    <>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="w-16 shrink-0 text-xs tabular-nums text-zinc-500">
          {TIME.format(message.at)}
        </span>
        <Icon className="size-4 shrink-0 text-zinc-400" aria-hidden />
        <span className="font-semibold tabular-nums">
          {leadKey ? formatPhone(phoneNumber) : "No Lead"}
        </span>
        <span
          className={cn(
            "rounded-md px-1.5 py-0.5 text-xs font-medium",
            side === "person" ? "bg-zinc-100 text-zinc-700" : "bg-sky-100 text-sky-900",
          )}
        >
          {side === "person" ? "From the person" : "From the Client"}
        </span>
        {message.channel === "call" && <KindPill message={message} />}
        {message.channel === "call" && message.durationSec !== null && (
          <span className="text-xs tabular-nums text-zinc-600">
            {formatDuration(message.durationSec)}
          </span>
        )}
        <span className="ml-auto truncate text-xs text-zinc-500">{source}</span>
      </span>
      {message.channel === "text" && message.body && (
        <span className="mt-1 block truncate text-sm text-zinc-700 sm:pl-[4.75rem]">
          {message.body}
        </span>
      )}
      {!leadKey && (
        <span className="mt-1 block text-xs text-zinc-500 sm:pl-[4.75rem]">
          Between our own numbers, or with no number told apart: it joins no Lead.
        </span>
      )}
    </>
  );
  return (
    <li>
      {leadKey ? (
        <button
          type="button"
          onClick={() => onOpen(leadKey)}
          className="w-full px-5 py-3 text-left hover:bg-zinc-50"
        >
          {content}
        </button>
      ) : (
        <div className="px-5 py-3">{content}</div>
      )}
    </li>
  );
}

function Toggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | undefined;
  options: [T | undefined, string][];
  onChange: (value: T | undefined) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-zinc-200 p-0.5">
      {options.map(([option, name]) => (
        <button
          key={name}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium",
            value === option ? "bg-white shadow" : "text-zinc-600 hover:text-zinc-900",
          )}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
