import { createFileRoute, Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { Check, CircleCheck, CircleDashed, CircleX, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { CallSlingCompanies } from "@/components/callsling-companies";
import { CallSlingNumbers } from "@/components/callsling-numbers";
import { useHealth, useRecentDeliveries } from "@/hooks/use-routing";
import { webhookAddress, type StoredDelivery } from "@/lib/callsling";
import { failingRows } from "@/lib/health";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/callsling")({
  head: () => ({ meta: [{ title: "CallSling · Leads Dashboard" }] }),
  component: CallSlingPage,
});

function CallSlingPage() {
  const { session } = Route.useRouteContext();
  const deliveries = useRecentDeliveries();

  return (
    <AppShell
      session={session}
      view={{ kind: "agency", page: "callsling" }}
      title="CallSling"
      subtitle="Which Client each CallSling company's calls go to, each number's Source, and everything CallSling has sent. Whether calls and texts are getting through is on Health."
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <section
          aria-labelledby="callsling-webhook"
          className="rounded-xl border border-zinc-200 bg-white p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <h2 id="callsling-webhook" className="font-semibold tracking-tight">
              Webhook
            </h2>
            <HealthSummary />
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            CallSling sends each call and text here as it happens. This address goes in CallSling's
            webhook settings.
          </p>
          <div className="mt-4">
            <AddressField value={webhookAddress()} />
          </div>
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-6">
          <h2 className="font-semibold tracking-tight">Companies</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Each CallSling company's calls go to the Client picked here. A company that isn't
            assigned to one keeps its calls in Unassigned until it is.
          </p>
          <div className="mt-4">
            <CallSlingCompanies />
          </div>
        </section>

        <section
          aria-labelledby="callsling-numbers"
          className="rounded-xl border border-zinc-200 bg-white p-6"
        >
          <h2 id="callsling-numbers" className="font-semibold tracking-tight">
            Numbers
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Each tracking number's Source, as CallSling labels it. A Client's calls are filtered by
            these. CallSling doesn't let the dashboard read its labels yet, so they're typed in
            here; a number without one shows as itself.
          </p>
          <div className="mt-4">
            <CallSlingNumbers />
          </div>
        </section>

        <section
          aria-labelledby="callsling-deliveries"
          className="rounded-xl border border-zinc-200 bg-white p-6"
        >
          <h2 id="callsling-deliveries" className="font-semibold tracking-tight">
            Deliveries
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Everything CallSling has sent, newest first, exactly as received.
          </p>
          <div className="mt-4">
            <DeliveryList
              deliveries={deliveries.data ?? null}
              error={deliveries.error ? messageOf(deliveries.error) : undefined}
            />
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function HealthSummary() {
  const health = useHealth();
  const rows = health.data?.filter((row) => row.system === "callsling");
  const failing = rows ? failingRows(rows).length : 0;
  const tone =
    health.error || failing > 0
      ? "bad"
      : rows !== undefined && rows.length > 0
        ? "good"
        : "unknown";
  const text = health.error
    ? "couldn't be read"
    : !rows
      ? "checking…"
      : rows.length === 0
        ? "nothing checked yet"
        : failing > 0
          ? `${String(failing)} failing`
          : "all OK";
  const Icon = tone === "bad" ? CircleX : tone === "good" ? CircleCheck : CircleDashed;
  return (
    <Link
      to="/health"
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium hover:bg-zinc-100",
        tone === "bad" ? "text-red-700" : "text-zinc-600",
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "size-4 shrink-0",
          tone === "bad" && "text-red-600",
          tone === "good" && "text-emerald-600",
          tone === "unknown" && "text-zinc-300",
        )}
      />
      Health: {text}
    </Link>
  );
}

function AddressField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 2000);
  }

  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-md bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-600">
        {value}
      </code>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label="Copy webhook address"
        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function DeliveryList({
  deliveries,
  error,
}: {
  deliveries: StoredDelivery[] | null;
  error: string | undefined;
}) {
  if (error !== undefined && error !== "")
    return <Notice tone="bad">Couldn't load the deliveries: {error}</Notice>;
  if (deliveries === null) return <p className="text-sm text-zinc-400">Loading…</p>;
  if (deliveries.length === 0) {
    return (
      <p className="rounded-lg bg-zinc-50 px-4 py-6 text-center text-sm text-zinc-500">
        Nothing yet. Once the address and signature key are in, make a test call or text to a
        CallSling number and it shows up here.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
      {deliveries.map((delivery) => (
        <li key={delivery.id}>
          <details className="group">
            <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm hover:bg-zinc-50">
              <span className="font-medium tabular-nums">{when(delivery.received_at)}</span>
              <span className="min-w-0 flex-1 truncate text-zinc-500">{summarize(delivery)}</span>
            </summary>
            <pre className="max-h-96 overflow-auto bg-zinc-950 px-4 py-3 text-xs leading-relaxed text-zinc-100">
              {pretty(delivery)}
            </pre>
          </details>
        </li>
      ))}
    </ul>
  );
}

function Notice({ tone, children }: { tone: "good" | "bad" | "warn"; children: ReactNode }) {
  return (
    <p
      className={cn(
        "rounded-lg px-3 py-2 text-sm",
        tone === "good" && "bg-emerald-50 text-emerald-800",
        tone === "bad" && "bg-red-50 text-red-800",
        tone === "warn" && "bg-amber-50 text-amber-900",
      )}
    >
      {children}
    </p>
  );
}

function summarize(delivery: StoredDelivery): string {
  const { payload } = delivery;
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
    const keys = Object.keys(payload);
    return keys.length > 0 ? keys.join(", ") : "empty object";
  }
  return delivery.content_type ?? "no content type";
}

function pretty(delivery: StoredDelivery): string {
  return delivery.payload === null || delivery.payload === undefined
    ? delivery.body
    : JSON.stringify(delivery.payload, null, 2);
}

function when(iso: string): string {
  return format(new Date(iso), "d MMM, HH:mm:ss");
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error)
    return String(error.message);
  return String(error);
}
