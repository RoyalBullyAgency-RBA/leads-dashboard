// The agency view's CallSling page. Its health checks (#14) are read-only (Stefan, 2026-10-18: "a
// health check, not something I set variables in"): whether CallSling is delivering, whether each
// key is set in Lovable Cloud's secrets (masked), whether CallSling accepts the API key, and every
// delivery as it arrives, and the 15-minute sync's last run (#69). The keys themselves are set in Lovable, never here. What is set here is
// which Client each CallSling company's calls go to (#30), and each tracking number's Source
// label (#32).
import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { Check, CircleCheck, CircleDashed, CircleX, Copy, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { CallSlingCompanies } from "@/components/callsling-companies";
import { CallSlingNumbers } from "@/components/callsling-numbers";
import {
  SECRET_NAMES,
  checkApiKey,
  connectionStatus,
  keyHints,
  recentDeliveries,
  syncStatus,
  webhookAddress,
  type ConnectionStatus,
  type KeyHints,
  type StoredDelivery,
  type SyncStatus,
} from "@/lib/callsling";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/callsling")({
  head: () => ({ meta: [{ title: "CallSling · Leads Dashboard" }] }),
  component: CallSlingPage,
});

const REFRESH_MS = 10_000;

type Health = "ok" | "bad" | "warn" | "checking";

type HealthCheck = { health: Health; summary: ReactNode };

function CallSlingPage() {
  const { session } = Route.useRouteContext();
  // undefined until the first answer; null when there is no status row yet.
  const [status, setStatus] = useState<ConnectionStatus | null | undefined>(undefined);
  const [hints, setHints] = useState<KeyHints | null>(null);
  const [deliveries, setDeliveries] = useState<StoredDelivery[] | null>(null);
  // undefined until the first answer; null before the sync's first run.
  const [sync, setSync] = useState<SyncStatus | null | undefined>(undefined);
  const [errors, setErrors] = useState<LoadErrors>({});

  // Each part updates as soon as its own answer arrives, so a slow or failing one doesn't hold
  // the others on "Checking…".
  const refresh = useCallback(async () => {
    const errorFor = (part: keyof LoadErrors) => (message: string | undefined) =>
      setErrors((previous) => ({ ...previous, [part]: message }));
    await Promise.all([
      load(connectionStatus(), setStatus, errorFor("status")),
      load(keyHints(), setHints, errorFor("keys")),
      load(recentDeliveries(), setDeliveries, errorFor("deliveries")),
      load(syncStatus(), setSync, errorFor("sync")),
    ]);
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return (
    <AppShell
      session={session}
      view={{ kind: "agency", page: "callsling" }}
      title="CallSling"
      subtitle="Which Client each CallSling company's calls go to, each number's Source, and whether calls and texts are getting from CallSling into the dashboard. Checked every 10 seconds."
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <section className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
          <CheckRow label="Webhook" check={webhookCheck(deliveries, errors.deliveries)}>
            <AddressField value={webhookAddress()} />
          </CheckRow>
          <CheckRow label="Refused deliveries" check={refusedCheck(status, errors.status)} />
          <CheckRow label="15-minute sync" check={syncCheck(sync, errors.sync)} />
          <CheckRow
            label="Signature key"
            check={keyCheck(hints?.signatureKeyHint, SECRET_NAMES.signature, hints, errors.keys)}
          />
          <CheckRow
            label="API key"
            check={keyCheck(hints?.apiKeyHint, SECRET_NAMES.api, hints, errors.keys)}
          />
          {hints?.apiKeyHint && (
            <ApiCheckRow
              status={status}
              statusError={errors.status}
              hints={hints}
              onChecked={refresh}
            />
          )}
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
            <DeliveryList deliveries={deliveries} error={errors.deliveries} />
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function CheckRow({
  label,
  check,
  action,
  children,
}: {
  label: string;
  check: HealthCheck;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex gap-3 px-5 py-4">
      <HealthIcon health={check.health} />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="text-sm font-medium">{label}</p>
            <div
              className={cn(
                "mt-0.5 text-sm",
                check.health === "bad" ? "text-red-700" : "text-zinc-500",
              )}
            >
              {check.summary}
            </div>
          </div>
          {action}
        </div>
        {children}
      </div>
    </div>
  );
}

function HealthIcon({ health }: { health: Health }) {
  const shared = "mt-0.5 size-5 shrink-0";
  if (health === "ok") {
    return <CircleCheck className={cn(shared, "text-emerald-600")} aria-label="OK" />;
  }
  if (health === "bad") {
    return <CircleX className={cn(shared, "text-red-600")} aria-label="Failing" />;
  }
  if (health === "warn") {
    return <TriangleAlert className={cn(shared, "text-amber-500")} aria-label="Needs attention" />;
  }
  return (
    <CircleDashed className={cn(shared, "animate-spin text-zinc-300")} aria-label="Checking" />
  );
}

// We can't read CallSling's settings, so a delivery is the proof the address is pasted there.
function webhookCheck(deliveries: StoredDelivery[] | null, error: string | undefined): HealthCheck {
  if (error) return { health: "bad", summary: `Couldn't read the deliveries. ${error}` };
  if (deliveries === null) return { health: "checking", summary: "Checking…" };
  const last = deliveries[0]?.received_at;
  return last
    ? { health: "ok", summary: `Last delivery received ${when(last)}.` }
    : {
        health: "warn",
        summary: "Nothing received yet. This address needs to be in CallSling's webhook settings.",
      };
}

// The timer starts a run every 15 minutes (#69). One that ended much longer ago than that means
// runs have stopped, whatever the last one said.
const SYNC_OVERDUE_MS = 45 * 60_000;

function syncCheck(sync: SyncStatus | null | undefined, error: string | undefined): HealthCheck {
  if (error) return { health: "bad", summary: `Couldn't read the sync's last run. ${error}` };
  if (sync === undefined) return { health: "checking", summary: "Checking…" };
  if (!sync?.last_run_started_at) {
    return {
      health: "warn",
      summary:
        "Hasn't run yet. Every 15 minutes it reads the recent calls and texts from CallSling's API, so texts and busy or missed calls show up too.",
    };
  }
  const ran = `Last run ${when(sync.last_run_started_at)}: ${sync.last_run_message ?? "no result recorded"}`;
  const ended = Date.parse(sync.last_run_ended_at ?? sync.last_run_started_at);
  if (Date.now() - ended > SYNC_OVERDUE_MS) {
    return { health: "warn", summary: `${ran} Nothing has run since; its timer may have stopped.` };
  }
  switch (sync.last_run_outcome) {
    case "done":
    case "out-of-time":
      return { health: "ok", summary: ran };
    case "waiting":
    case "rate-limited":
      return { health: "warn", summary: ran };
    default:
      return { health: "bad", summary: ran };
  }
}

function refusedCheck(
  status: ConnectionStatus | null | undefined,
  error: string | undefined,
): HealthCheck {
  if (error) return { health: "bad", summary: `Couldn't read the connection status. ${error}` };
  if (status === undefined) return { health: "checking", summary: "Checking…" };
  if (status?.last_refused_at) {
    const reason = status.last_refused_reason ?? "no reason recorded";
    return { health: "warn", summary: `Last refused ${when(status.last_refused_at)}: ${reason}` };
  }
  return { health: "ok", summary: "None refused." };
}

function keyCheck(
  hint: string | null | undefined,
  secret: string,
  hints: KeyHints | null,
  error: string | undefined,
): HealthCheck {
  if (error) return { health: "bad", summary: `Couldn't check this key. ${error}` };
  if (hints === null) return { health: "checking", summary: "Checking…" };
  if (hint) {
    return {
      health: "ok",
      summary: (
        <>
          Set in Lovable:{" "}
          <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-700">
            {hint}
          </code>
        </>
      ),
    };
  }
  return {
    health: "bad",
    summary: (
      <>
        Not set. Lovable Cloud has no secret named <code className="font-mono">{secret}</code>.
      </>
    ),
  };
}

function ApiCheckRow({
  status,
  statusError,
  hints,
  onChecked,
}: {
  status: ConnectionStatus | null | undefined;
  statusError: string | undefined;
  hints: KeyHints;
  onChecked: () => Promise<void>;
}) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setChecking(true);
    setError(null);
    try {
      await checkApiKey();
      await onChecked();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setChecking(false);
    }
  }

  return (
    <CheckRow
      label="CallSling API"
      check={
        error
          ? { health: "bad", summary: error }
          : statusError
            ? { health: "bad", summary: `Couldn't read the last test result. ${statusError}` }
            : apiCheck(status, hints)
      }
      action={
        <button
          type="button"
          onClick={() => void run()}
          disabled={checking}
          className="shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
        >
          {checking ? "Testing…" : "Test now"}
        </button>
      }
    />
  );
}

// A test result only counts for the key it tested, matched by fingerprint.
function apiCheck(status: ConnectionStatus | null | undefined, hints: KeyHints): HealthCheck {
  if (status === undefined) return { health: "checking", summary: "Checking…" };
  const message = status?.api_check_message;
  const testedThisKey =
    Boolean(hints.apiKeyFingerprint) &&
    status?.api_checked_key_fingerprint === hints.apiKeyFingerprint;
  if (!status?.api_checked_at || !message || !testedThisKey) {
    return { health: "warn", summary: "Not tested with this key yet." };
  }
  if (message.startsWith("CallSling accepted")) {
    return { health: "ok", summary: `${message} (${when(status.api_checked_at)})` };
  }
  // The test goes through the relay on our server (ADR 0001); a failure on our side says so.
  const ourServer = message.startsWith("Our server");
  const ipBlocked = message.includes("IP is not authorized");
  return {
    health: "bad",
    summary: (
      <>
        {ourServer ? "Failed" : "CallSling refused it"} {when(status.api_checked_at)}: {message}
        {ipBlocked && (
          <span className="mt-1 block text-zinc-500">
            CallSling only answers server addresses it has approved, and it no longer accepts our
            server's. If our server's address has changed, CallSling must approve the new one. New
            calls still arrive through the webhook.
          </span>
        )}
      </>
    ),
  };
}

function AddressField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
  if (error) return <Notice tone="bad">Couldn't load the deliveries: {error}</Notice>;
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

// The payload's top-level field names, until a real sample says which ones matter.
function summarize(delivery: StoredDelivery): string {
  const { payload } = delivery;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const keys = Object.keys(payload);
    return keys.length ? keys.join(", ") : "empty object";
  }
  return delivery.content_type ?? "no content type";
}

function pretty(delivery: StoredDelivery): string {
  return delivery.payload == null ? delivery.body : JSON.stringify(delivery.payload, null, 2);
}

function when(iso: string): string {
  return format(new Date(iso), "d MMM, HH:mm:ss");
}

type LoadErrors = {
  status?: string | undefined;
  keys?: string | undefined;
  deliveries?: string | undefined;
  sync?: string | undefined;
};

async function load<T>(
  request: Promise<T>,
  onValue: (value: T) => void,
  onError: (message: string | undefined) => void,
): Promise<void> {
  try {
    onValue(await request);
    onError(undefined);
  } catch (error) {
    onError(messageOf(error));
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) return String(error.message);
  return String(error);
}
