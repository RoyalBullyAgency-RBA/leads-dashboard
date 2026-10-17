// CallSling connection (#14, Stefan 2026-10-17: "the dashboard where you ask me the API key and
// the webhook URL"). The webhook address to paste into CallSling, the two keys (saved, never shown
// back), an API key test that shows CallSling's own answer, and every delivery as it arrives.
import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { Check, Copy } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import {
  checkApiKey,
  connectionStatus,
  recentDeliveries,
  saveKey,
  webhookAddress,
  type ConnectionStatus,
  type KeyKind,
  type StoredDelivery,
} from "@/lib/callsling";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/callsling")({
  head: () => ({ meta: [{ title: "CallSling connection · Leads Dashboard" }] }),
  component: CallSlingPage,
});

const REFRESH_MS = 10_000;

function CallSlingPage() {
  const { session } = Route.useRouteContext();
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [deliveries, setDeliveries] = useState<StoredDelivery[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [nextStatus, nextDeliveries] = await Promise.all([
        connectionStatus(),
        recentDeliveries(),
      ]);
      setStatus(nextStatus);
      setDeliveries(nextDeliveries);
      setLoadError(null);
    } catch (error) {
      setLoadError(messageOf(error));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return (
    <AppShell
      session={session}
      page="callsling"
      title="CallSling connection"
      subtitle="How calls and texts get from CallSling into the dashboard"
    >
      <div className="mx-auto max-w-2xl space-y-6">
        {loadError && <Notice tone="bad">Couldn't load the connection: {loadError}</Notice>}

        <Section
          step={1}
          title="Webhook address"
          done={deliveries !== null && deliveries.length > 0}
          intro="Paste this into CallSling's webhook settings, so CallSling sends each new call and text here."
        >
          <CopyField value={webhookAddress()} />
        </Section>

        <Section
          step={2}
          title="Signature key"
          done={Boolean(status?.signature_key_set_at)}
          intro="In CallSling: Account → API Integration → Generate Signature Key. Paste it here. The dashboard uses it to accept only deliveries CallSling signed."
        >
          <KeyForm
            kind="signature"
            label="Signature key"
            savedAt={status?.signature_key_set_at ?? null}
            onSaved={refresh}
          />
        </Section>

        <Section
          step={3}
          title="API key"
          done={status?.api_check_message?.startsWith("CallSling accepted") ?? false}
          intro="For fetching past calls. Paste the API key from CallSling, then test it."
        >
          <KeyForm
            kind="api"
            label="API key"
            savedAt={status?.api_key_set_at ?? null}
            onSaved={refresh}
          />
          {status?.api_key_set_at && <ApiCheck status={status} onChecked={refresh} />}
        </Section>

        <Section
          step={4}
          title="Deliveries"
          done={deliveries !== null && deliveries.length > 0}
          intro="Everything CallSling has sent, newest first, exactly as received. Checked every 10 seconds."
        >
          {status?.last_refused_at && (
            <Notice tone="warn">
              Last refused delivery {when(status.last_refused_at)}: {status.last_refused_reason}
            </Notice>
          )}
          <DeliveryList deliveries={deliveries} />
        </Section>
      </div>
    </AppShell>
  );
}

function Section({
  step,
  title,
  intro,
  done,
  children,
}: {
  step: number;
  title: string;
  intro: string;
  done: boolean;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-6">
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
            done ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-600",
          )}
        >
          {done ? <Check className="size-3.5" /> : step}
        </span>
        <h2 className="font-semibold tracking-tight">{title}</h2>
      </div>
      <p className="mt-2 text-sm text-zinc-500">{intro}</p>
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex gap-2">
      <input
        readOnly
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-700"
        aria-label="Webhook address"
      />
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium hover:bg-zinc-50"
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function KeyForm({
  kind,
  label,
  savedAt,
  onSaved,
}: {
  kind: KeyKind;
  label: string;
  savedAt: string | null;
  onSaved: () => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await saveKey(kind, value);
      setValue("");
      await onSaved();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-2">
      <p className="text-sm">
        {savedAt ? (
          <span className="text-emerald-700">
            Saved {when(savedAt)}. It isn't shown again; paste a new one to replace it.
          </span>
        ) : (
          <span className="text-zinc-500">Not saved yet.</span>
        )}
      </p>
      <div className="flex gap-2">
        <input
          type="password"
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={savedAt ? `New ${label.toLowerCase()}` : label}
          aria-label={label}
          className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving || !value.trim()}
          className="shrink-0 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
    </form>
  );
}

function ApiCheck({
  status,
  onChecked,
}: {
  status: ConnectionStatus;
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

  const ipBlocked = status.api_check_message?.includes("IP is not authorized") ?? false;
  const accepted = status.api_check_message?.startsWith("CallSling accepted") ?? false;

  return (
    <div className="space-y-2 border-t border-zinc-100 pt-3">
      <button
        type="button"
        onClick={() => void run()}
        disabled={checking}
        className="rounded-lg border border-zinc-200 px-3.5 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
      >
        {checking ? "Testing…" : "Test the API key"}
      </button>
      {status.api_checked_at && status.api_check_message && (
        <Notice tone={accepted ? "good" : "bad"}>
          <span className="font-medium">CallSling's answer {when(status.api_checked_at)}:</span>{" "}
          {status.api_check_message}
          {ipBlocked && (
            <span className="mt-1 block">
              CallSling only answers server addresses it has approved, and ours isn't one yet. Past
              calls can't be fetched until that changes. New calls still come in through the
              webhook.
            </span>
          )}
        </Notice>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

function DeliveryList({ deliveries }: { deliveries: StoredDelivery[] | null }) {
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

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) return String(error.message);
  return String(error);
}
