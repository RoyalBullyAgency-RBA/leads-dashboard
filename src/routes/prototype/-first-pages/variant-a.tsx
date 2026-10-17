// PROTOTYPE variant A: split-screen entry; app with a campaign sidebar, a table, and the
// detail alongside the list. Round 3 (Stefan, 2026-10-17): round 1's layout, neutral colours,
// the plain "Leads Dashboard" mark.
import {
  CheckCircle2,
  LogOut,
  MessageSquareText,
  Phone,
  PhoneMissed,
  Search,
  X,
} from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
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

export const name = "Split entry, sidebar";

const ROOT = {
  "--accent-solid": "#18181b",
  fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
} as CSSProperties;

export function VariantA({ signedIn = false }: { signedIn?: boolean }) {
  const auth = useFakeAuth("signin", signedIn);
  if (auth.screen === "app" && auth.user)
    return (
      <div style={ROOT}>
        <App user={auth.user} onSignOut={auth.signOut} />
      </div>
    );
  return (
    <div style={ROOT} className="grid min-h-screen bg-white text-zinc-900 lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-zinc-950 p-12 text-white xl:p-16 lg:flex lg:flex-col">
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage: "radial-gradient(ellipse at 70% 20%, black, transparent 65%)",
          }}
        />
        <div
          aria-hidden
          className="absolute -right-40 -top-40 size-[32rem] rounded-full bg-white/[0.06] blur-3xl"
        />
        <div className="relative flex items-center gap-3">
          <BrandMark className="bg-white text-zinc-950" />
          <span className="text-lg font-semibold tracking-tight">Leads Dashboard</span>
        </div>
        <div className="relative mt-auto max-w-lg">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl xl:leading-[1.1]">
            Every client's calls, texts and forms, in one place.
          </h1>
          <p className="mt-5 text-base text-white/60 xl:text-lg">
            A record of everything that reaches our clients, grouped the way CallSling groups it.
          </p>
          <ul className="mt-10 space-y-3 text-sm text-white/80">
            {[
              "Every call and text, by campaign",
              "Nothing hidden, junk included",
              "Recordings next to every call",
            ].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-white/40" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-16 text-xs text-white/40">Internal tool</p>
      </aside>

      <main className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <BrandMark />
            <span className="text-lg font-semibold tracking-tight">Leads Dashboard</span>
          </div>
          <div className="mb-8 flex rounded-lg bg-zinc-100 p-1 text-sm font-medium">
            {(["signin", "signup"] as const).map((s) => (
              <button
                key={s}
                onClick={() => auth.setScreen(s)}
                className={cn(
                  "flex-1 rounded-md py-2 transition",
                  auth.screen === s
                    ? "bg-white text-zinc-900 shadow-sm"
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

function AuthForm({
  mode,
  onDone,
}: {
  mode: "signin" | "signup";
  onDone: (email: string, name?: string) => void;
}) {
  const [nameV, setName] = useState("");
  const [email, setEmail] = useState("");
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(email, nameV || undefined);
      }}
    >
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-zinc-900">
          {mode === "signin" ? "Welcome back" : "Create your account"}
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          {mode === "signin"
            ? "Sign in to see today's calls and texts."
            : "Takes a minute. You'll go straight in."}
        </p>
      </div>
      {mode === "signup" && (
        <div className="space-y-2">
          <Label htmlFor="a-name">Full name</Label>
          <Input
            id="a-name"
            value={nameV}
            onChange={(e) => setName(e.target.value)}
            placeholder="Jamie Smith"
            className="h-11"
          />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="a-email">Email</Label>
        <Input
          id="a-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="h-11"
        />
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="a-pw">Password</Label>
          {mode === "signin" && <span className="text-xs text-zinc-500">Forgot password?</span>}
        </div>
        <Input id="a-pw" type="password" placeholder="••••••••" className="h-11" />
      </div>
      <Button type="submit" className="h-11 w-full bg-zinc-950 text-white hover:bg-zinc-800">
        {mode === "signin" ? "Sign in" : "Create account"}
      </Button>
      <div className="relative py-1 text-center text-xs text-zinc-400">
        <span className="relative z-10 bg-white px-2">or</span>
        <span className="absolute inset-x-0 top-1/2 h-px bg-zinc-200" />
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full"
        onClick={() => onDone("you@example.com")}
      >
        <GoogleG /> Continue with Google
      </Button>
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
    <div className="flex h-screen bg-zinc-50 text-zinc-900">
      <nav className="flex w-64 shrink-0 flex-col border-r border-zinc-200 bg-white">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <BrandMark />
          <span className="font-semibold tracking-tight">Leads Dashboard</span>
        </div>
        <div className="px-3">
          <SideItem
            active={!campaign}
            onClick={() => setCampaign(null)}
            label="All messages"
            count={MESSAGES.length}
          />
        </div>
        <p className="px-5 pb-1 pt-6 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Campaigns
        </p>
        <div className="flex-1 space-y-0.5 overflow-y-auto px-3">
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
        <div className="flex items-center gap-3 border-t border-zinc-200 p-4">
          <span className="flex size-8 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">
            {user.name.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-zinc-500">{user.email}</p>
          </div>
          <button
            onClick={onSignOut}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            aria-label="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </nav>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-4 border-b border-zinc-200 bg-white px-8 py-5">
          <div className="mr-auto">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">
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
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, number, city"
              className="h-9 w-64 pl-9"
            />
          </div>
          <div className="flex rounded-lg bg-zinc-100 p-0.5 text-sm">
            {(["all", "call", "text"] as const).map((k) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={cn(
                  "rounded-md px-3 py-1.5 font-medium",
                  kind === k ? "bg-white shadow-sm" : "text-zinc-500 hover:text-zinc-800",
                )}
              >
                {k === "all" ? "All" : k === "call" ? "Calls" : "Texts"}
              </button>
            ))}
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <div className="min-w-0 flex-1 overflow-y-auto px-8 py-6">
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-left text-xs font-medium text-zinc-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Caller</th>
                    {!campaign && <th className="px-4 py-3 font-medium">Campaign</th>}
                    <th className="px-4 py-3 font-medium">What</th>
                    <th className="px-4 py-3 font-medium">Location</th>
                    <th className="px-4 py-3 text-right font-medium">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {rows.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => setSelected(m)}
                      className={cn(
                        "cursor-pointer transition hover:bg-zinc-50",
                        selected?.id === m.id && "bg-zinc-100 hover:bg-zinc-100",
                      )}
                    >
                      <td className="px-4 py-3">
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
                          <span>{statusLabel(m)}</span>
                          {m.durationSec ? (
                            <span className="tabular-nums text-zinc-400">
                              {fmtDuration(m.durationSec)}
                            </span>
                          ) : null}
                          <FlagChip flag={m.flag} />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-zinc-600">{m.location}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-zinc-500">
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
          </div>

          {selected && (
            <aside className="w-[380px] shrink-0 overflow-y-auto border-l border-zinc-200 bg-white p-6">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    {selected.kind === "call" ? "Call" : "Text"} · {selected.campaign}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold">
                    {selected.callerName ?? "Unknown caller"}
                  </h2>
                  <p className="text-sm tabular-nums text-zinc-500">{selected.callerPhone}</p>
                </div>
                <button
                  onClick={() => setSelected(null)}
                  className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="mt-3">
                <FlagChip flag={selected.flag} />
              </div>
              <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
                <Field k="When" v={fmtWhen(selected.at)} />
                <Field k="Status" v={statusLabel(selected)} />
                <Field k="Company" v={selected.company} />
                <Field k="Location" v={selected.location} />
                <Field k="Tracking number" v={selected.trackingNumber} />
                {selected.kind === "call" && (
                  <Field k="Duration" v={fmtDuration(selected.durationSec) || "—"} />
                )}
              </dl>
              {selected.text && (
                <div className="mt-6 rounded-2xl rounded-tl-sm bg-zinc-100 p-4 text-sm leading-relaxed">
                  {selected.text}
                </div>
              )}
              {selected.hasRecording && (
                <div className="mt-6 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Recording
                  </p>
                  <RecordingMock m={selected} />
                  <p className="pt-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Transcript
                  </p>
                  <TranscriptPending />
                </div>
              )}
            </aside>
          )}
        </div>
      </section>
    </div>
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
        "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition",
        active ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        {sub && (
          <span
            className={cn("block truncate text-xs", active ? "text-white/60" : "text-zinc-400")}
          >
            {sub}
          </span>
        )}
      </span>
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

function KindIcon({ m }: { m: SampleMessage }) {
  if (m.kind === "text") return <MessageSquareText className="size-4 text-zinc-600" />;
  if (m.status === "completed") return <Phone className="size-4 text-zinc-600" />;
  return <PhoneMissed className="size-4 text-zinc-400" />;
}

function Field({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-400">{k}</dt>
      <dd className="mt-0.5 font-medium text-zinc-800">{v}</dd>
    </div>
  );
}
