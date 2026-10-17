// PROTOTYPE variant A (Stefan's pick, 2026-10-17), made neutral: split-screen entry; app with a
// campaign sidebar, a table, and the detail alongside the list. Two tones to compare: all
// greyscale, or greyscale with one quiet blue accent.
import { LogOut, MessageSquareText, Phone, PhoneMissed, Search, X } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  CAMPAIGNS,
  MESSAGES,
  fmtDuration,
  fmtWhen,
  statusLabel,
  type SampleMessage,
} from "./sample-data";
import {
  BrandMark,
  FlagChip,
  RecordingMock,
  SampleNote,
  TranscriptPending,
  useFakeAuth,
  type FakeUser,
} from "./shared";

export type Tone = "neutral" | "blue";

const TONES: Record<Tone, CSSProperties> = {
  neutral: {
    "--accent-solid": "#18181b",
    "--accent-hover": "#3f3f46",
    "--accent-soft": "#f4f4f5",
    "--accent-soft-text": "#18181b",
  } as CSSProperties,
  blue: {
    "--accent-solid": "#2563eb",
    "--accent-hover": "#1d4ed8",
    "--accent-soft": "#eff6ff",
    "--accent-soft-text": "#1d4ed8",
  } as CSSProperties,
};

const FONT = { fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif" };

const primaryBtn =
  "inline-flex h-10 w-full items-center justify-center rounded-lg bg-[var(--accent-solid)] text-sm font-medium text-white transition hover:bg-[var(--accent-hover)]";

export function VariantA({ tone, signedIn = false }: { tone: Tone; signedIn?: boolean }) {
  const auth = useFakeAuth("signin", signedIn);
  const style = { ...TONES[tone], ...FONT };
  if (auth.screen === "app" && auth.user)
    return (
      <div style={style}>
        <App user={auth.user} onSignOut={auth.signOut} />
      </div>
    );
  return (
    <div style={style} className="grid min-h-screen bg-white text-zinc-900 lg:grid-cols-2">
      <aside className="hidden flex-col border-r border-zinc-200 bg-zinc-50 p-10 lg:flex">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <span className="font-semibold tracking-tight">Leads Dashboard</span>
        </div>
        <div className="my-auto max-w-md py-12">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            Every client's calls and texts, in one place.
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-zinc-500">
            Grouped by campaign, with recordings, so nothing that reaches a client gets missed.
          </p>
          <Preview />
        </div>
        <p className="text-xs text-zinc-400">Internal tool</p>
      </aside>

      <main className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-[360px]">
          <div className="mb-10 flex items-center gap-2.5 lg:hidden">
            <BrandMark />
            <span className="font-semibold tracking-tight">Leads Dashboard</span>
          </div>
          <div className="mb-8 grid grid-cols-2 rounded-lg bg-zinc-100 p-1 text-sm font-medium">
            {(["signin", "signup"] as const).map((s) => (
              <button
                key={s}
                onClick={() => auth.setScreen(s)}
                className={cn(
                  "rounded-md py-1.5 transition",
                  auth.screen === s
                    ? "bg-white text-zinc-900 shadow-sm ring-1 ring-zinc-200"
                    : "text-zinc-500 hover:text-zinc-800",
                )}
              >
                {s === "signin" ? "Sign in" : "Create account"}
              </button>
            ))}
          </div>
          <AuthForm mode={auth.screen === "signup" ? "signup" : "signin"} onDone={auth.signIn} />
        </div>
      </main>
    </div>
  );
}

// A few sample rows, so the entry page shows what's inside.
function Preview() {
  const rows = MESSAGES.filter((m) => m.callerName && !m.flag).slice(0, 3);
  return (
    <div className="mt-10 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-zinc-200">
      <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-2.5 text-xs text-zinc-500">
        <span className="font-medium text-zinc-700">Today</span>
        <span>Sample</span>
      </div>
      {rows.map((m) => (
        <div
          key={m.id}
          className="flex items-center gap-3 border-b border-zinc-100 px-4 py-3 last:border-0"
        >
          <KindIcon m={m} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{m.callerName}</p>
            <p className="truncate text-xs text-zinc-500">{m.campaign}</p>
          </div>
          <span className="text-xs tabular-nums text-zinc-400">{statusLabel(m)}</span>
        </div>
      ))}
    </div>
  );
}

function AuthForm({
  mode,
  onDone,
}: {
  mode: "signin" | "signup";
  onDone: (email: string, name?: string) => void;
}) {
  const [nameV, setName] = useState("");
  const [email, setEmail] = useState("");
  const input = "h-10 border-zinc-200 shadow-none focus-visible:ring-zinc-300";
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(email, nameV || undefined);
      }}
    >
      <div>
        <h2 className="text-xl font-semibold tracking-tight">
          {mode === "signin" ? "Sign in" : "Create an account"}
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          {mode === "signin"
            ? "Welcome back. Enter your details to continue."
            : "Takes a minute. You'll go straight in."}
        </p>
      </div>
      {mode === "signup" && (
        <div className="space-y-1.5">
          <Label htmlFor="a-name">Full name</Label>
          <Input
            id="a-name"
            value={nameV}
            onChange={(e) => setName(e.target.value)}
            placeholder="Jamie Smith"
            className={input}
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="a-email">Email</Label>
        <Input
          id="a-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className={input}
        />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="a-pw">Password</Label>
          {mode === "signin" && (
            <span className="text-xs text-zinc-500 hover:text-zinc-800">Forgot password?</span>
          )}
        </div>
        <Input id="a-pw" type="password" placeholder="••••••••" className={input} />
      </div>
      <button type="submit" className={primaryBtn}>
        {mode === "signin" ? "Sign in" : "Create account"}
      </button>
      <div className="relative text-center text-xs text-zinc-400">
        <span className="relative z-10 bg-white px-2">or</span>
        <span className="absolute inset-x-0 top-1/2 h-px bg-zinc-200" />
      </div>
      <button
        type="button"
        onClick={() => onDone("you@example.com")}
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-white text-sm font-medium text-zinc-800 ring-1 ring-zinc-200 transition hover:bg-zinc-50"
      >
        <GoogleG /> Continue with Google
      </button>
      <p className="text-center text-xs text-zinc-400">
        Prototype: any details work. Nothing is saved.
      </p>
    </form>
  );
}

function GoogleG() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"
      />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z" />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"
      />
    </svg>
  );
}

type KindFilter = "all" | "call" | "text";

function App({ user, onSignOut }: { user: FakeUser; onSignOut: () => void }) {
  const [campaign, setCampaign] = useState<string | null>(null);
  const [kind, setKind] = useState<KindFilter>("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<SampleMessage | null>(null);

  const rows = useMemo(
    () =>
      MESSAGES.filter(
        (m) =>
          (!campaign || m.campaign === campaign) &&
          (kind === "all" || m.kind === kind) &&
          (!q ||
            `${m.callerName ?? ""} ${m.callerPhone} ${m.location}`
              .toLowerCase()
              .includes(q.toLowerCase())),
      ),
    [campaign, kind, q],
  );
  const current = CAMPAIGNS.find((c) => c.name === campaign);

  return (
    <div className="flex h-screen bg-white text-zinc-900">
      <nav className="flex w-60 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50/60">
        <div className="flex items-center gap-2.5 px-4 py-4">
          <BrandMark className="size-7" />
          <span className="text-sm font-semibold tracking-tight">Leads Dashboard</span>
        </div>
        <div className="px-2">
          <SideItem
            active={!campaign}
            onClick={() => setCampaign(null)}
            label="All messages"
            count={MESSAGES.length}
          />
        </div>
        <p className="px-4 pb-1 pt-5 text-xs font-medium text-zinc-400">Campaigns</p>
        <div className="flex-1 space-y-px overflow-y-auto px-2">
          {CAMPAIGNS.map((c) => (
            <SideItem
              key={c.name}
              active={campaign === c.name}
              onClick={() => setCampaign(c.name)}
              label={c.name}
              sub={c.company}
              count={MESSAGES.filter((m) => m.campaign === c.name).length}
            />
          ))}
        </div>
        <div className="flex items-center gap-2.5 border-t border-zinc-200 p-3">
          <span className="flex size-7 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700">
            {user.name.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-zinc-500">{user.email}</p>
          </div>
          <button
            onClick={onSignOut}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-700"
            aria-label="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </nav>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-3 border-b border-zinc-200 px-6 py-4">
          <div className="mr-auto">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight">
                {current ? current.name : "All messages"}
              </h1>
              <SampleNote />
            </div>
            <p className="text-sm text-zinc-500">
              {current
                ? `${current.company} · tracking ${current.trackingNumber}`
                : `${CAMPAIGNS.length} campaigns`}{" "}
              · {rows.length} messages, last 4 days
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, number, city"
              className="h-9 w-60 border-zinc-200 pl-8 shadow-none"
            />
          </div>
          <div className="flex rounded-lg bg-zinc-100 p-0.5 text-sm">
            {(["all", "call", "text"] as const).map((k) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={cn(
                  "rounded-md px-3 py-1 font-medium transition",
                  kind === k
                    ? "bg-white text-zinc-900 shadow-sm ring-1 ring-zinc-200"
                    : "text-zinc-500 hover:text-zinc-800",
                )}
              >
                {k === "all" ? "All" : k === "call" ? "Calls" : "Texts"}
              </button>
            ))}
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <div className="min-w-0 flex-1 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-white text-left text-xs text-zinc-500 shadow-[inset_0_-1px_0_#e4e4e7]">
                <tr>
                  <th className="px-6 py-2.5 font-medium">Caller</th>
                  {!campaign && <th className="px-4 py-2.5 font-medium">Campaign</th>}
                  <th className="px-4 py-2.5 font-medium">What</th>
                  <th className="px-4 py-2.5 font-medium">Location</th>
                  <th className="px-6 py-2.5 text-right font-medium">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((m) => (
                  <tr
                    key={m.id}
                    onClick={() => setSelected(m)}
                    className={cn(
                      "cursor-pointer transition-colors hover:bg-zinc-50",
                      selected?.id === m.id &&
                        "bg-[var(--accent-soft)] hover:bg-[var(--accent-soft)]",
                    )}
                  >
                    <td className="px-6 py-3">
                      <p className="font-medium">{m.callerName ?? "Unknown caller"}</p>
                      <p className="text-xs tabular-nums text-zinc-500">{m.callerPhone}</p>
                    </td>
                    {!campaign && (
                      <td className="px-4 py-3">
                        <p>{m.campaign}</p>
                        <p className="text-xs text-zinc-500">{m.company}</p>
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <KindIcon m={m} />
                        <span className="text-zinc-700">{statusLabel(m)}</span>
                        {m.durationSec ? (
                          <span className="tabular-nums text-zinc-400">
                            {fmtDuration(m.durationSec)}
                          </span>
                        ) : null}
                        <FlagChip flag={m.flag} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">{m.location}</td>
                    <td className="whitespace-nowrap px-6 py-3 text-right tabular-nums text-zinc-500">
                      {fmtWhen(m.at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && (
              <p className="p-10 text-center text-sm text-zinc-500">Nothing matches.</p>
            )}
          </div>

          {selected && <Detail m={selected} onClose={() => setSelected(null)} />}
        </div>
      </section>
    </div>
  );
}

function Detail({ m, onClose }: { m: SampleMessage; onClose: () => void }) {
  return (
    <aside className="w-[360px] shrink-0 overflow-y-auto border-l border-zinc-200 p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-500">
            {m.kind === "call" ? "Call" : "Text"} · {m.campaign}
          </p>
          <h2 className="mt-1 text-lg font-semibold">{m.callerName ?? "Unknown caller"}</h2>
          <p className="text-sm tabular-nums text-zinc-500">{m.callerPhone}</p>
        </div>
        <button
          onClick={onClose}
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          aria-label="Close"
        >
          <X className="size-4" />
        </button>
      </div>
      {m.flag && (
        <div className="mt-3">
          <FlagChip flag={m.flag} />
        </div>
      )}
      <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-zinc-100 pt-5 text-sm">
        <Field k="When" v={fmtWhen(m.at)} />
        <Field k="Status" v={statusLabel(m)} />
        <Field k="Company" v={m.company} />
        <Field k="Location" v={m.location} />
        <Field k="Tracking number" v={m.trackingNumber} />
        {m.kind === "call" && <Field k="Duration" v={fmtDuration(m.durationSec) || "—"} />}
      </dl>
      {m.text && (
        <div className="mt-6 rounded-lg bg-zinc-50 p-4 text-sm leading-relaxed ring-1 ring-zinc-200">
          {m.text}
        </div>
      )}
      {m.hasRecording && (
        <div className="mt-6 space-y-3 border-t border-zinc-100 pt-5">
          <p className="text-xs font-medium text-zinc-500">Recording</p>
          <RecordingMock m={m} />
          <p className="pt-2 text-xs font-medium text-zinc-500">Transcript</p>
          <TranscriptPending />
        </div>
      )}
    </aside>
  );
}

function SideItem({
  active,
  onClick,
  label,
  sub,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  sub?: string;
  count: number;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
        active
          ? "bg-[var(--accent-soft)] text-[var(--accent-soft-text)] ring-1 ring-zinc-200"
          : "text-zinc-700 hover:bg-zinc-100",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        {sub && <span className="block truncate text-xs text-zinc-400">{sub}</span>}
      </span>
      <span className="text-xs tabular-nums text-zinc-400">{count}</span>
    </button>
  );
}

function KindIcon({ m }: { m: SampleMessage }) {
  if (m.kind === "text") return <MessageSquareText className="size-4 text-zinc-500" />;
  if (m.status === "completed") return <Phone className="size-4 text-zinc-500" />;
  return <PhoneMissed className="size-4 text-zinc-300" />;
}

function Field({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{k}</dt>
      <dd className="mt-0.5 font-medium text-zinc-800">{v}</dd>
    </div>
  );
}
