// The signed-in view (#23): every CallSling call as a Message, grouped by client (the CallSling
// company) with its campaigns under it ("the view is like per client", Stefan, 2026-10-17), newest
// first, with the selected one's details alongside. Layout from the accepted prototype (round 3
// of A). Deliveries the app can't read are listed and marked, never dropped.
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ExternalLink,
  FileQuestion,
  History,
  PhoneIncoming,
  PhoneOutgoing,
  Radio,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { allDeliveries, type StoredDelivery } from "@/lib/callsling";
import {
  byCompany,
  formatCentral,
  formatDuration,
  toMessages,
  type CompanyGroup,
  type Field,
  type Message,
  type UnreadDelivery,
} from "@/lib/messages";
import { cn } from "@/lib/utils";

// The chosen client, campaign or "couldn't read" lives in the address, so "All messages" clears
// it and a view can be linked to.
type DashboardSearch = { company?: string; campaign?: string; view?: "unread" };

export const Route = createFileRoute("/_authed/dashboard")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  validateSearch: (search: Record<string, unknown>): DashboardSearch => {
    const out: DashboardSearch = {};
    if (typeof search["company"] === "string") out.company = search["company"];
    if (typeof search["campaign"] === "string") out.campaign = search["campaign"];
    if (search["view"] === "unread") out.view = "unread";
    return out;
  },
  component: Dashboard,
});

const REFRESH_MS = 10_000;

type Filter =
  | { kind: "all" }
  | { kind: "company"; companyId: string }
  | { kind: "campaign"; companyId: string; campaignId: string }
  | { kind: "unread" };

type Row =
  | { kind: "message"; id: string; at: Date; message: Message }
  | { kind: "unread"; id: string; at: Date; delivery: UnreadDelivery };

function Dashboard() {
  const { session } = Route.useRouteContext();
  const [deliveries, setDeliveries] = useState<StoredDelivery[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const filter = filterFrom(Route.useSearch());
  const navigate = Route.useNavigate();
  const setFilter = (next: Filter) => void navigate({ search: searchFor(next) });

  useEffect(() => {
    let live = true;
    // One request at a time, so a slow answer can't overwrite a newer one.
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const rows = await allDeliveries();
        if (!live) return;
        setDeliveries(rows);
        setError(null);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : String(e));
      } finally {
        loading = false;
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  const { messages, unread } = useMemo(() => toMessages(deliveries ?? []), [deliveries]);
  const companies = useMemo(() => byCompany(messages), [messages]);
  const rows = useMemo(() => rowsFor(filter, messages, unread), [filter, messages, unread]);
  const selected = rows.find((row) => row.id === selectedId) ?? null;
  const callCount = rows.filter((row) => row.kind === "message").length;
  const heading = headingFor(filter, companies, callCount, unread.length);

  const sidebar = (
    <ClientList
      companies={companies}
      unreadCount={unread.length}
      filter={filter}
      onFilter={(next) => {
        setFilter(next);
        setSelectedId(null);
      }}
    />
  );

  let body: ReactNode;
  if (deliveries === null && !error) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else if (deliveries === null) body = <LoadError message={error} />;
  else if (deliveries.length === 0) body = <EmptyState />;
  else
    body = (
      <div className="flex items-start gap-6">
        <div className="min-w-0 flex-1 space-y-4">
          {error && <LoadError message={error} stale />}
          <MobileFilter
            companies={companies}
            unreadCount={unread.length}
            filter={filter}
            onFilter={setFilter}
          />
          <MessageTable
            rows={rows}
            // With the details open, the columns the details repeat make way for it.
            showCampaign={filter.kind !== "campaign" && !selected}
            showTracking={!selected}
            selectedId={selected?.id ?? null}
            onSelect={setSelectedId}
          />
        </div>
        {selected && <Details row={selected} onClose={() => setSelectedId(null)} />}
      </div>
    );

  return (
    <AppShell
      session={session}
      page="messages"
      pageNarrowed={filter.kind !== "all"}
      title={heading.title}
      subtitle={heading.subtitle}
      sidebar={sidebar}
    >
      {body}
    </AppShell>
  );
}

function filterFrom(search: DashboardSearch): Filter {
  if (search.view === "unread") return { kind: "unread" };
  if (search.company && search.campaign)
    return { kind: "campaign", companyId: search.company, campaignId: search.campaign };
  if (search.company) return { kind: "company", companyId: search.company };
  return { kind: "all" };
}

function searchFor(filter: Filter): DashboardSearch {
  if (filter.kind === "unread") return { view: "unread" };
  if (filter.kind === "campaign") return { company: filter.companyId, campaign: filter.campaignId };
  if (filter.kind === "company") return { company: filter.companyId };
  return {};
}

function rowsFor(filter: Filter, messages: Message[], unread: UnreadDelivery[]): Row[] {
  const messageRows: Row[] = messages
    .filter((m) => {
      if (filter.kind === "company") return m.company.id === filter.companyId;
      if (filter.kind === "campaign")
        return m.company.id === filter.companyId && m.campaign.id === filter.campaignId;
      return filter.kind === "all";
    })
    .map((message) => ({ kind: "message", id: message.key, at: message.at, message }));
  const unreadRows: Row[] =
    filter.kind === "all" || filter.kind === "unread"
      ? unread.map((delivery) => ({
          kind: "unread",
          id: `delivery:${delivery.deliveryId}`,
          at: delivery.receivedAt,
          delivery,
        }))
      : [];
  return [...messageRows, ...unreadRows].sort((a, b) => b.at.getTime() - a.at.getTime());
}

function headingFor(
  filter: Filter,
  companies: CompanyGroup[],
  count: number,
  unreadCount: number,
): { title: string; subtitle: string } {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const messages = plural(count, "call", "calls");
  if (filter.kind === "unread")
    return {
      title: "Couldn't read",
      subtitle: `${plural(unreadCount, "delivery", "deliveries")} kept as received, not shown as calls yet`,
    };
  const company = filter.kind === "all" ? null : companies.find((c) => c.id === filter.companyId);
  if (filter.kind === "campaign") {
    const campaign = company?.campaigns.find((c) => c.id === filter.campaignId);
    return {
      title: campaign?.name ?? "Campaign",
      subtitle: `${company?.name ?? ""} · ${messages}`,
    };
  }
  if (company) {
    const campaigns = `${company.campaigns.length} ${company.campaigns.length === 1 ? "campaign" : "campaigns"}`;
    return { title: company.name, subtitle: `${campaigns} · ${messages}` };
  }
  const clients = `${companies.length} ${companies.length === 1 ? "client" : "clients"}`;
  const unread = unreadCount ? ` · ${unreadCount} couldn't be read` : "";
  return { title: "All messages", subtitle: `${clients} · ${messages}, newest first${unread}` };
}

function ClientList({
  companies,
  unreadCount,
  filter,
  onFilter,
}: {
  companies: CompanyGroup[];
  unreadCount: number;
  filter: Filter;
  onFilter: (filter: Filter) => void;
}) {
  return (
    <div className="pb-4">
      <p className="px-5 pb-1 pt-6 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
        Clients
      </p>
      {companies.length === 0 && <p className="px-5 text-sm text-zinc-400">None yet</p>}
      <div className="space-y-2 px-3">
        {companies.map((company) => (
          <div key={company.id}>
            <SideItem
              label={company.name}
              count={company.count}
              active={filter.kind === "company" && filter.companyId === company.id}
              onClick={() => onFilter({ kind: "company", companyId: company.id })}
            />
            <div className="ml-3 mt-0.5 space-y-0.5 border-l border-zinc-200 pl-2">
              {company.campaigns.map((campaign) => (
                <SideItem
                  key={campaign.id}
                  label={campaign.name}
                  count={campaign.count}
                  small
                  active={
                    filter.kind === "campaign" &&
                    filter.companyId === company.id &&
                    filter.campaignId === campaign.id
                  }
                  onClick={() =>
                    onFilter({ kind: "campaign", companyId: company.id, campaignId: campaign.id })
                  }
                />
              ))}
            </div>
          </div>
        ))}
        {unreadCount > 0 && (
          <SideItem
            label="Couldn't read"
            count={unreadCount}
            active={filter.kind === "unread"}
            onClick={() => onFilter({ kind: "unread" })}
          />
        )}
      </div>
    </div>
  );
}

function SideItem({
  label,
  count,
  active,
  small,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  small?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm transition",
        small ? "py-1.5" : "py-2 font-medium",
        active ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-xs tabular-nums",
          active ? "bg-white/15" : "bg-zinc-100 text-zinc-500",
        )}
      >
        {count}
      </span>
    </button>
  );
}

// The sidebar is hidden on small screens, so the same choice is a dropdown there.
function MobileFilter({
  companies,
  unreadCount,
  filter,
  onFilter,
}: {
  companies: CompanyGroup[];
  unreadCount: number;
  filter: Filter;
  onFilter: (filter: Filter) => void;
}) {
  const value =
    filter.kind === "company"
      ? `company:${filter.companyId}`
      : filter.kind === "campaign"
        ? `campaign:${filter.companyId}:${filter.campaignId}`
        : filter.kind;
  return (
    <select
      aria-label="Client or campaign"
      value={value}
      onChange={(e) => {
        const [kind, companyId = "", campaignId = ""] = e.target.value.split(":");
        if (kind === "company") onFilter({ kind, companyId });
        else if (kind === "campaign") onFilter({ kind, companyId, campaignId });
        else onFilter({ kind: kind === "unread" ? "unread" : "all" });
      }}
      className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm md:hidden"
    >
      <option value="all">All messages</option>
      {companies.map((company) => [
        <option key={company.id} value={`company:${company.id}`}>
          {company.name} ({company.count})
        </option>,
        ...company.campaigns.map((campaign) => (
          <option
            key={`${company.id}:${campaign.id}`}
            value={`campaign:${company.id}:${campaign.id}`}
          >
            {"  "}
            {campaign.name} ({campaign.count})
          </option>
        )),
      ])}
      {unreadCount > 0 && <option value="unread">Couldn't read ({unreadCount})</option>}
    </select>
  );
}

function MessageTable({
  rows,
  showCampaign,
  showTracking,
  selectedId,
  onSelect,
}: {
  rows: Row[];
  showCampaign: boolean;
  showTracking: boolean;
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
                />
              ) : (
                <UnreadCells
                  delivery={row.delivery}
                  span={3 + Number(showCampaign) + Number(showTracking)}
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
}: {
  message: Message;
  showCampaign: boolean;
  showTracking: boolean;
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
      {showTracking && (
        <td className="whitespace-nowrap px-4 py-3 tabular-nums text-zinc-600">
          {message.trackingNumber ?? ""}
        </td>
      )}
      {showCampaign && (
        <td className="px-4 py-3">
          <p>{message.campaign.name}</p>
          <p className="text-xs text-zinc-500">{message.company.name}</p>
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

function DirectionIcon({ direction }: { direction: string | null }) {
  return direction?.toLowerCase() === "outbound" ? (
    <PhoneOutgoing className="size-4 text-zinc-500" />
  ) : (
    <PhoneIncoming className="size-4 text-zinc-500" />
  );
}

function Details({ row, onClose }: { row: Row; onClose: () => void }) {
  const fields = row.kind === "message" ? row.message.fields : row.delivery.fields;
  return (
    <aside className="fixed inset-0 z-20 overflow-y-auto bg-white p-6 lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:max-h-[calc(100vh-10rem)] lg:w-[400px] lg:shrink-0 lg:rounded-xl lg:border lg:border-zinc-200">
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
              {row.message.campaign.name} · {row.message.company.name}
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
      <FieldList fields={fields} />

      {row.kind === "message" &&
        row.message.earlier.map((earlier) => (
          <section key={earlier.deliveryId} className="mt-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Sent earlier for this call · {formatCentral(earlier.receivedAt)}
            </p>
            <FieldList fields={earlier.fields} />
          </section>
        ))}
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

function LoadError({ message, stale }: { message: string | null; stale?: boolean }) {
  return (
    <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-100">
      {stale ? "Couldn't refresh; showing what was loaded before. " : "Couldn't load messages. "}
      {message}
    </p>
  );
}

function EmptyState() {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-zinc-200 bg-white p-8">
      <h2 className="text-lg font-semibold tracking-tight">Nothing here yet</h2>
      <p className="mt-1 text-sm text-zinc-500">Calls and texts come in from CallSling:</p>
      <ul className="mt-6 space-y-5">
        <WayIn
          icon={<Radio className="size-4" />}
          title="New calls and texts"
          body="CallSling sends each new call and text here as it happens, once the dashboard's webhook address and signature key are set up."
        />
        <WayIn
          icon={<History className="size-4" />}
          title="Past calls"
          body="Fetched with CallSling's API key. CallSling currently refuses our server's address, so this waits on CallSling approving it."
        />
      </ul>
      <Link
        to="/callsling"
        className="mt-6 inline-flex rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
      >
        Check CallSling health
      </Link>
    </div>
  );
}

function WayIn({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600">
        {icon}
      </span>
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-zinc-500">{body}</p>
      </div>
    </li>
  );
}
