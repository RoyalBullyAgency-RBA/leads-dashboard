// Messages newest first, with the chosen one's details alongside (#23): everything CallSling sent,
// and every earlier delivery of the same call. Layout from the accepted prototype (round 3 of A).
// A delivery the app couldn't read is listed and marked, never dropped.
import { ExternalLink, FileQuestion, Phone, PhoneIncoming, PhoneOutgoing, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  formatCentral,
  formatDuration,
  type Field,
  type Message,
  type Origin,
  type UnreadDelivery,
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
const NEVER = () => false;

// Give it a `key` per view, so a choice made in one view doesn't carry into the next. With
// `sourceOf`, each Message's Source takes the tracking number's column (#32): a number with no
// Source label shows as itself, and the details still give the number. `aside` sits where the
// details go, below the list on a small screen, and gives way while a Message is open, so the
// list keeps its width. `companies` false drops the Company column where the page names the one
// company already. A Message names its CallSling company, not the campaign (#40, Q15), except
// where `namesCampaign` says its campaign must be told apart from another under the same name.
export function MessageList({
  messages,
  unread = NO_UNREAD,
  sourceOf,
  aside,
  companies = true,
  namesCampaign = NEVER,
}: {
  messages: Message[];
  unread?: UnreadDelivery[];
  sourceOf?: (message: Message) => string;
  aside?: ReactNode;
  companies?: boolean;
  namesCampaign?: (message: Message) => boolean;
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
          showCompany={companies && !selected}
          showTracking={!selected && !sourceOf}
          sourceOf={sourceOf}
          namesCampaign={namesCampaign}
          selectedId={selected?.id ?? null}
          onSelect={setSelectedId}
        />
      </div>
      {selected ? (
        <Details row={selected} namesCampaign={namesCampaign} onClose={() => setSelectedId(null)} />
      ) : (
        aside && <div className="w-full lg:w-72 lg:shrink-0">{aside}</div>
      )}
    </div>
  );
}

function MessageTable({
  rows,
  showCompany,
  showTracking,
  sourceOf,
  namesCampaign,
  selectedId,
  onSelect,
}: {
  rows: Row[];
  showCompany: boolean;
  showTracking: boolean;
  sourceOf: ((message: Message) => string) | undefined;
  namesCampaign: (message: Message) => boolean;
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
            {showCompany && <th className="px-4 py-3 font-medium">Company</th>}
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
                  showCompany={showCompany}
                  showTracking={showTracking}
                  source={sourceOf?.(row.message)}
                  campaign={namesCampaign(row.message)}
                />
              ) : (
                <UnreadCells
                  delivery={row.delivery}
                  span={3 + Number(showCompany) + Number(showTracking) + Number(Boolean(sourceOf))}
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
  showCompany,
  showTracking,
  source,
  campaign,
}: {
  message: Message;
  showCompany: boolean;
  showTracking: boolean;
  source: string | undefined;
  campaign: boolean;
}) {
  return (
    <>
      <td className="whitespace-nowrap px-4 py-3">
        <span className="flex items-center gap-2">
          <DirectionIcon direction={message.direction} />
          Call{message.direction ? ` · ${message.direction}` : ""}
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
      {showCompany && (
        <td className="px-4 py-3">
          <p>{message.company.name}</p>
          {campaign && <p className="text-xs text-zinc-500">Campaign {message.campaign.name}</p>}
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

// An imported call has no direction (the CSV gives none), so it gets a plain phone.
function DirectionIcon({ direction }: { direction: string | null }) {
  if (!direction) return <Phone className="size-4 text-zinc-500" />;
  return direction.toLowerCase() === "outbound" ? (
    <PhoneOutgoing className="size-4 text-zinc-500" />
  ) : (
    <PhoneIncoming className="size-4 text-zinc-500" />
  );
}

function Details({
  row,
  namesCampaign,
  onClose,
}: {
  row: Row;
  namesCampaign: (message: Message) => boolean;
  onClose: () => void;
}) {
  const fields = row.kind === "message" ? row.message.fields : row.delivery.fields;
  return (
    <aside className="fixed inset-0 z-20 overflow-y-auto bg-white p-6 lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:max-h-[calc(100vh-12rem)] lg:w-[400px] lg:shrink-0 lg:rounded-xl lg:border lg:border-zinc-200">
      <div className="flex items-start justify-between gap-4">
        {row.kind === "message" ? (
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Call{row.message.direction ? ` · ${row.message.direction}` : ""}
            </p>
            <h2 className="mt-1 text-lg font-semibold tabular-nums">
              {row.message.callerNumber ?? "Unknown caller"}
            </h2>
            <p className="text-sm text-zinc-500">
              {row.message.company.name}
              {namesCampaign(row.message) && ` · Campaign ${row.message.campaign.name}`}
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

      {row.kind === "message" && (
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
      {row.kind === "message" && <Origins origins={row.message.origins} />}
      <FieldList fields={fields} />

      {row.kind === "message" &&
        row.message.earlier.map((earlier, i) => (
          <section key={i} className="mt-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Sent earlier for this call
            </p>
            <Origins origins={earlier.origins} />
            <FieldList fields={earlier.fields} />
          </section>
        ))}
    </aside>
  );
}

// Where a version came from: the webhook, or each import that had it (#43, story 23).
function Origins({ origins }: { origins: Origin[] }) {
  return (
    <ul aria-label="Came from" className="mt-2 space-y-1 text-xs text-zinc-600">
      {origins.map((origin) => (
        <li
          key={origin.kind === "webhook" ? origin.deliveryId : `${origin.importId}:${origin.line}`}
          className="rounded-md bg-zinc-50 px-2 py-1 [overflow-wrap:anywhere]"
        >
          {origin.kind === "webhook" ? (
            <>From the webhook, received {formatCentral(origin.receivedAt)}</>
          ) : (
            <>
              From <span className="font-medium text-zinc-800">{origin.fileName}</span>, line{" "}
              {origin.line}, uploaded {formatCentral(origin.uploadedAt)}
            </>
          )}
        </li>
      ))}
    </ul>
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

function FieldList({ fields }: { fields: Field[] }) {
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

// CallSling's own word, as a sentence: "no-answer" reads "No-answer".
function statusLabel(status: string | null): string {
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : "";
}

export function LoadError({ message, stale }: { message: string | null; stale?: boolean }) {
  return (
    <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-100">
      {stale ? "Couldn't refresh; showing what was loaded before. " : "Couldn't load. "}
      {message}
    </p>
  );
}
