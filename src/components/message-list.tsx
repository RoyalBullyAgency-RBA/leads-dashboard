// Messages newest first, with the chosen one's details alongside (#23): everything CallSling sent,
// in every version of the same call or text, labelled by feed (#68). A text shows what it said
// (#70). Layout from the accepted prototype (round 3 of A).
// A delivery the app couldn't read is listed and marked, never dropped.
import {
  ExternalLink,
  FileQuestion,
  MessageSquareText,
  PhoneIncoming,
  PhoneOutgoing,
  X,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  FEED_LABEL,
  formatCentral,
  formatDuration,
  statusLabel,
  type Field,
  type Message,
  type UnreadDelivery,
  type Version,
} from "@/lib/messages";
import { cn } from "@/lib/utils";

type Row =
  | { kind: "message"; id: string; at: Date; message: Message }
  | { kind: "unread"; id: string; at: Date; delivery: UnreadDelivery };

// Messages and unread deliveries as one list, newest first.
function rowsFor(messages: Message[], unread: UnreadDelivery[]): Row[] {
  const rows: Row[] = [
    ...messages.map((message): Row => ({
      kind: "message",
      id: message.key,
      at: message.at,
      message,
    })),
    ...unread.map((delivery): Row => ({
      kind: "unread",
      id: `delivery:${delivery.deliveryId}`,
      at: delivery.receivedAt,
      delivery,
    })),
  ];
  return rows.sort((a, b) => b.at.getTime() - a.at.getTime());
}

const NO_UNREAD: UnreadDelivery[] = [];

// Give it a `key` per view, so a choice made in one view doesn't carry into the next. With
// `sourceOf`, each Message's Source takes the tracking number's column (#32): a number with no
// Source label shows as itself, and the details still give the number. `aside` sits where the
// details go, below the list on a small screen, and gives way while a Message is open, so the
// list keeps its width. `campaigns` false drops the Campaign column where the page names the one
// campaign already.
export function MessageList({
  messages,
  unread = NO_UNREAD,
  sourceOf,
  aside,
  campaigns = true,
}: {
  messages: Message[];
  unread?: UnreadDelivery[];
  sourceOf?: (message: Message) => string;
  aside?: ReactNode;
  campaigns?: boolean;
}) {
  const rows = useMemo(() => rowsFor(messages, unread), [messages, unread]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = rows.find((row) => row.id === selectedId) ?? null;
  return (
    <div className={cn("flex items-start gap-6", aside && "flex-col lg:flex-row")}>
      <div className="w-full min-w-0 flex-1">
        <MessageTable
          rows={rows}
          // With the details open, the columns the details repeat make way for it.
          showCampaign={campaigns && !selected}
          showTracking={!selected && !sourceOf}
          sourceOf={sourceOf}
          selectedId={selected?.id ?? null}
          onSelect={setSelectedId}
        />
      </div>
      {selected ? (
        <Details row={selected} onClose={() => setSelectedId(null)} />
      ) : (
        aside && <div className="w-full lg:w-72 lg:shrink-0">{aside}</div>
      )}
    </div>
  );
}

function MessageTable({
  rows,
  showCampaign,
  showTracking,
  sourceOf,
  selectedId,
  onSelect,
}: {
  rows: Row[];
  showCampaign: boolean;
  showTracking: boolean;
  sourceOf: ((message: Message) => string) | undefined;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
          <tr>
            <th className="px-4 py-3 font-medium">What</th>
            <th className="px-4 py-3 font-medium">Caller</th>
            {sourceOf && <th className="px-4 py-3 font-medium">Source</th>}
            {showTracking && <th className="px-4 py-3 font-medium">Tracking number</th>}
            {showCampaign && <th className="px-4 py-3 font-medium">Campaign</th>}
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 text-right font-medium">Length</th>
            <th className="px-4 py-3 text-right font-medium">When (Central)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((row) => (
            <tr
              key={row.id}
              onClick={() => onSelect(row.id)}
              className={cn(
                "cursor-pointer transition hover:bg-zinc-50",
                row.id === selectedId && "bg-zinc-100 hover:bg-zinc-100",
              )}
            >
              {row.kind === "message" ? (
                <MessageCells
                  message={row.message}
                  showCampaign={showCampaign}
                  showTracking={showTracking}
                  source={sourceOf?.(row.message)}
                />
              ) : (
                <UnreadCells
                  delivery={row.delivery}
                  span={3 + Number(showCampaign) + Number(showTracking) + Number(Boolean(sourceOf))}
                />
              )}
              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-zinc-500">
                {formatCentral(row.at)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-10 text-center text-sm text-zinc-500">Nothing here.</p>}
    </div>
  );
}

function MessageCells({
  message,
  showCampaign,
  showTracking,
  source,
}: {
  message: Message;
  showCampaign: boolean;
  showTracking: boolean;
  source: string | undefined;
}) {
  return (
    <>
      <td className="whitespace-nowrap px-4 py-3">
        <span className="flex items-center gap-2">
          <ChannelIcon message={message} />
          {whatOf(message)}
        </span>
      </td>
      <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums">
        {message.callerNumber ?? "Unknown"}
      </td>
      {source !== undefined && <td className="whitespace-nowrap px-4 py-3">{source}</td>}
      {showTracking && (
        <td className="whitespace-nowrap px-4 py-3 tabular-nums text-zinc-600">
          {message.trackingNumber ?? ""}
        </td>
      )}
      {showCampaign && (
        <td className="px-4 py-3">
          <p className={cn(!message.campaign && "text-zinc-400")}>
            {message.campaign?.name ?? "No campaign"}
          </p>
          <p className="text-xs text-zinc-500">{message.company?.name ?? "No company"}</p>
        </td>
      )}
      <td className="whitespace-nowrap px-4 py-3 text-zinc-700">{statusLabel(message.status)}</td>
      <td className="px-4 py-3 text-right tabular-nums text-zinc-500">
        {formatDuration(message.durationSec)}
      </td>
    </>
  );
}

function UnreadCells({ delivery, span }: { delivery: UnreadDelivery; span: number }) {
  return (
    <>
      <td className="whitespace-nowrap px-4 py-3">
        <span className="flex items-center gap-2 text-zinc-500">
          <FileQuestion className="size-4" />
          {delivery.event ?? "Unknown"}
        </span>
      </td>
      <td colSpan={span} className="px-4 py-3">
        <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-100">
          Couldn't read: {delivery.reason}
        </span>
      </td>
    </>
  );
}

// "Call · Outbound", "Text · Incoming".
function whatOf(message: Message): string {
  const channel = message.channel === "text" ? "Text" : "Call";
  return message.direction ? `${channel} · ${message.direction}` : channel;
}

function ChannelIcon({ message }: { message: Message }) {
  if (message.channel === "text") return <MessageSquareText className="size-4 text-zinc-500" />;
  return message.direction?.toLowerCase() === "outbound" ? (
    <PhoneOutgoing className="size-4 text-zinc-500" />
  ) : (
    <PhoneIncoming className="size-4 text-zinc-500" />
  );
}

function Details({ row, onClose }: { row: Row; onClose: () => void }) {
  return (
    <aside className="fixed inset-0 z-20 overflow-y-auto bg-white p-6 lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:max-h-[calc(100vh-12rem)] lg:w-[400px] lg:shrink-0 lg:rounded-xl lg:border lg:border-zinc-200">
      <div className="flex items-start justify-between gap-4">
        {row.kind === "message" ? (
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              {whatOf(row.message)}
            </p>
            <h2 className="mt-1 text-lg font-semibold tabular-nums">
              {row.message.callerNumber ?? "Unknown caller"}
            </h2>
            <p className="text-sm text-zinc-500">
              {[row.message.campaign?.name, row.message.company?.name]
                .filter(Boolean)
                .join(" · ") || "No company or campaign known"}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              {row.delivery.event ?? "Unknown event"}
            </p>
            <h2 className="mt-1 text-lg font-semibold">Couldn't read this delivery</h2>
            <p className="text-sm text-zinc-500">{row.delivery.reason}. It is kept as received.</p>
          </div>
        )}
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
          aria-label="Close"
        >
          <X className="size-4" />
        </button>
      </div>

      {row.kind === "message" && row.message.channel === "text" && (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
            <Fact label="When (Central)" value={formatCentral(row.message.at)} />
            <Fact label="Tracking number" value={row.message.trackingNumber ?? "—"} />
          </dl>
          <TextBody body={row.message.body} className="mt-6" />
        </>
      )}
      {row.kind === "message" && row.message.channel === "call" && (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
            <Fact label="When (Central)" value={formatCentral(row.message.at)} />
            <Fact label="Status" value={statusLabel(row.message.status) || "—"} />
            <Fact label="Length" value={formatDuration(row.message.durationSec) || "—"} />
            <Fact label="Tracking number" value={row.message.trackingNumber ?? "—"} />
          </dl>
          {row.message.recordingUrl && (
            <a
              href={row.message.recordingUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
            >
              Open recording in CallSling <ExternalLink className="size-3.5" />
            </a>
          )}
        </>
      )}

      <p className="mt-8 text-xs font-semibold uppercase tracking-wider text-zinc-400">
        Everything CallSling sent
      </p>
      {row.kind === "message" ? (
        <VersionList message={row.message} />
      ) : (
        <FieldList fields={row.delivery.fields} />
      )}
    </aside>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-400">{label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums text-zinc-800">{value}</dd>
    </div>
  );
}

// What a text said, as received; the dashboard has no way to answer it (#64, story 46).
export function TextBody({ body, className }: { body: string | null; className?: string }) {
  return (
    <p
      className={cn(
        "whitespace-pre-wrap rounded-lg bg-white px-3 py-2 text-sm text-zinc-800 ring-1 ring-zinc-200 [overflow-wrap:anywhere]",
        !body && "italic text-zinc-400",
        className,
      )}
    >
      {body || "No text"}
    </p>
  );
}

// Every version of a call or text, the shown one first and then the rest, newest first, each named by its
// feed and when it came (#68). The Client's view shows them under each call too (#51).
export function VersionList({ message }: { message: Message }) {
  return (
    <div className="space-y-4">
      {[message.shown, ...message.others].map((version, i) => (
        <section key={version.recordId} className="mt-2">
          <p className="text-xs font-semibold text-zinc-500">
            {i === 0 && message.others.length > 0 ? "Shown · " : ""}
            {versionLabel(version)}
          </p>
          <FieldList fields={version.fields} />
        </section>
      ))}
    </div>
  );
}

export function versionLabel(version: Version): string {
  const how = version.feed === "webhook" ? "received" : "read";
  return `${FEED_LABEL[version.feed]} · ${how} ${formatCentral(version.at)}`;
}

// Everything CallSling sent, path by path, exactly as it came. The Client's view shows it under
// each call too (#51).
export function FieldList({ fields }: { fields: Field[] }) {
  return (
    <dl className="mt-2 divide-y divide-zinc-100 text-xs">
      {fields.map(([path, value]) => (
        <div key={path} className="py-1.5">
          <dt className="font-mono text-zinc-500 [overflow-wrap:anywhere]">{path}</dt>
          <dd
            className={cn(
              "mt-0.5 font-mono [overflow-wrap:anywhere]",
              value === null || value === undefined ? "text-zinc-400" : "text-zinc-800",
            )}
          >
            {value === null || value === undefined
              ? "none"
              : typeof value === "string"
                ? value
                : JSON.stringify(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function LoadError({ message, stale }: { message: string | null; stale?: boolean }) {
  return (
    <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-100">
      {stale ? "Couldn't refresh; showing what was loaded before. " : "Couldn't load. "}
      {message}
    </p>
  );
}
