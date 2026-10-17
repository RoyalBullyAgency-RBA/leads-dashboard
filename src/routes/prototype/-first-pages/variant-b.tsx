// PROTOTYPE variant B: sign-in is the first page; app has a top bar, campaigns as sections
// of one feed, and each message opens on its own page.
import { ArrowLeft, ChevronDown, MessageSquareText, Phone, PhoneMissed } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  MESSAGES,
  byCampaign,
  fmtDay,
  fmtDuration,
  fmtTime,
  fmtWhen,
  initials,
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

export const name = "Sign-in first, campaign feed";

export function VariantB({ signedIn = false }: { signedIn?: boolean }) {
  const auth = useFakeAuth("signin", signedIn);
  if (auth.screen === "app" && auth.user) return <App user={auth.user} onSignOut={auth.signOut} />;
  const signup = auth.screen === "signup";
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f6f3ee] px-6 py-16 text-stone-900">
      <div className="w-full max-w-[400px]">
        <div className="flex flex-col items-center text-center">
          <BrandMark className="size-12 rounded-2xl" />
          <h1 className="mt-6 font-serif text-3xl tracking-tight">
            {signup ? "Join Royal Bully Leads" : "Royal Bully Leads"}
          </h1>
          <p className="mt-2 text-sm text-stone-500">
            {signup
              ? "Create an account to see every client's calls and texts."
              : "Sign in to pick up where the team left off."}
          </p>
        </div>
        <Form signup={signup} onDone={auth.signIn} />
        <p className="mt-6 text-center text-sm text-stone-500">
          {signup ? "Already have an account? " : "New here? "}
          <button
            className="font-medium text-stone-900 underline decoration-stone-300 underline-offset-4 hover:decoration-stone-900"
            onClick={() => auth.setScreen(signup ? "signin" : "signup")}
          >
            {signup ? "Sign in" : "Create an account"}
          </button>
        </p>
      </div>
      <p className="mt-16 text-xs text-stone-400">Prototype: any details work. Nothing is saved.</p>
    </div>
  );
}

function Form({
  signup,
  onDone,
}: {
  signup: boolean;
  onDone: (email: string, name?: string) => void;
}) {
  const [nameV, setName] = useState("");
  const [email, setEmail] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onDone(email, nameV || undefined);
      }}
      className="mt-8 space-y-4 rounded-2xl bg-white p-7 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(28,25,23,0.06)] ring-1 ring-stone-200/70"
    >
      {signup && (
        <div className="space-y-1.5">
          <Label htmlFor="b-name">Your name</Label>
          <Input
            id="b-name"
            value={nameV}
            onChange={(e) => setName(e.target.value)}
            className="h-11 bg-stone-50"
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="b-email">Email</Label>
        <Input
          id="b-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-11 bg-stone-50"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="b-pw">Password</Label>
        <Input id="b-pw" type="password" className="h-11 bg-stone-50" />
      </div>
      <Button
        type="submit"
        className="h-11 w-full rounded-xl bg-stone-900 text-white hover:bg-stone-800"
      >
        {signup ? "Create account" : "Sign in"}
      </Button>
    </form>
  );
}

type KindFilter = "all" | "call" | "text" | "flagged";

function App({ user, onSignOut }: { user: FakeUser; onSignOut: () => void }) {
  const [kind, setKind] = useState<KindFilter>("all");
  const [open, setOpen] = useState<SampleMessage | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const list = MESSAGES.filter((m) =>
    kind === "all" ? true : kind === "flagged" ? m.flag !== null : m.kind === kind,
  );
  const groups = byCampaign(list);

  return (
    <div className="min-h-screen bg-[#f6f3ee] text-stone-900">
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-[#f6f3ee]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-8 px-6">
          <button onClick={() => setOpen(null)} className="flex items-center gap-2.5">
            <BrandMark className="size-8" />
            <span className="font-serif text-lg tracking-tight">Royal Bully Leads</span>
          </button>
          <nav className="flex gap-1 text-sm">
            <span className="rounded-full bg-stone-900 px-3.5 py-1.5 font-medium text-white">
              Messages
            </span>
            <span
              className="cursor-not-allowed rounded-full px-3.5 py-1.5 text-stone-400"
              title="Later"
            >
              Clients
            </span>
            <span
              className="cursor-not-allowed rounded-full px-3.5 py-1.5 text-stone-400"
              title="Later"
            >
              Settings
            </span>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-stone-500 sm:inline">{user.name}</span>
            <button
              onClick={onSignOut}
              className="rounded-full px-3 py-1.5 text-stone-500 ring-1 ring-stone-300 hover:bg-white"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      {open ? (
        <Detail m={open} onBack={() => setOpen(null)} />
      ) : (
        <main className="mx-auto max-w-5xl px-6 pb-24 pt-10">
          <div className="flex flex-wrap items-end gap-4">
            <div className="mr-auto">
              <div className="flex items-center gap-2">
                <h1 className="font-serif text-4xl tracking-tight">Messages</h1>
                <SampleNote />
              </div>
              <p className="mt-1 text-sm text-stone-500">
                {list.length} calls and texts across {groups.length} campaigns, last 4 days
              </p>
            </div>
            <div className="flex gap-1.5">
              {(
                [
                  ["all", "Everything"],
                  ["call", "Calls"],
                  ["text", "Texts"],
                  ["flagged", "Flagged"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setKind(k)}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-sm transition",
                    kind === k
                      ? "bg-stone-900 text-white"
                      : "bg-white text-stone-600 ring-1 ring-stone-200 hover:ring-stone-400",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-10 space-y-10">
            {groups.map((g) => (
              <section key={g.name}>
                <button
                  onClick={() => setCollapsed((c) => ({ ...c, [g.name]: !c[g.name] }))}
                  className="group flex w-full items-baseline gap-3 border-b border-stone-300 pb-2 text-left"
                >
                  <h2 className="font-serif text-2xl tracking-tight">{g.name}</h2>
                  <span className="text-sm text-stone-500">{g.company}</span>
                  <span className="ml-auto text-sm tabular-nums text-stone-500">
                    {g.messages.length}
                  </span>
                  <ChevronDown
                    className={cn(
                      "size-4 self-center text-stone-400 transition",
                      collapsed[g.name] && "-rotate-90",
                    )}
                  />
                </button>
                {!collapsed[g.name] && (
                  <ul className="mt-2">
                    {g.messages.map((m) => (
                      <li key={m.id}>
                        <button
                          onClick={() => setOpen(m)}
                          className="flex w-full items-center gap-4 rounded-xl px-3 py-3 text-left transition hover:bg-white"
                        >
                          <span
                            className={cn(
                              "flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                              m.flag
                                ? "bg-stone-200 text-stone-500"
                                : "bg-amber-100 text-amber-900",
                            )}
                          >
                            {initials(m.callerName)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-medium">{m.callerName ?? m.callerPhone}</span>
                              <FlagChip flag={m.flag} />
                            </span>
                            <span className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-stone-500">
                              {m.kind === "text" ? (
                                <MessageSquareText className="size-3.5 shrink-0" />
                              ) : m.status === "completed" ? (
                                <Phone className="size-3.5 shrink-0" />
                              ) : (
                                <PhoneMissed className="size-3.5 shrink-0" />
                              )}
                              <span className="truncate">
                                {m.text ??
                                  `${statusLabel(m)}${m.durationSec ? ` · ${fmtDuration(m.durationSec)}` : ""} · ${m.location}`}
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 text-right text-sm tabular-nums text-stone-500">
                            <span className="block">{fmtTime(m.at)}</span>
                            <span className="block text-xs text-stone-400">{fmtDay(m.at)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </main>
      )}
    </div>
  );
}

function Detail({ m, onBack }: { m: SampleMessage; onBack: () => void }) {
  return (
    <main className="mx-auto max-w-3xl px-6 pb-24 pt-8">
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-stone-500 hover:text-stone-900"
      >
        <ArrowLeft className="size-4" /> All messages
      </button>
      <div className="mt-8 flex items-start gap-5">
        <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-amber-100 font-serif text-2xl text-amber-900">
          {initials(m.callerName)}
        </span>
        <div>
          <p className="text-sm text-stone-500">
            {m.kind === "call" ? "Call" : "Text"} to {m.company} · {m.campaign}
          </p>
          <h1 className="mt-1 font-serif text-4xl tracking-tight">
            {m.callerName ?? "Unknown caller"}
          </h1>
          <p className="mt-1 tabular-nums text-stone-600">
            {m.callerPhone} · {m.location}
          </p>
          <div className="mt-3">
            <FlagChip flag={m.flag} />
          </div>
        </div>
      </div>

      <div className="mt-10 grid gap-px overflow-hidden rounded-2xl bg-stone-200 ring-1 ring-stone-200 sm:grid-cols-4">
        {[
          ["When", fmtWhen(m.at)],
          ["Status", statusLabel(m)],
          ["Duration", m.kind === "call" ? fmtDuration(m.durationSec) || "—" : "—"],
          ["Tracking number", m.trackingNumber],
        ].map(([k, v]) => (
          <div key={k} className="bg-white p-4">
            <p className="text-xs text-stone-400">{k}</p>
            <p className="mt-1 text-sm font-medium">{v}</p>
          </div>
        ))}
      </div>

      {m.text && (
        <section className="mt-10">
          <h2 className="font-serif text-xl">What they wrote</h2>
          <blockquote className="mt-3 border-l-2 border-amber-400 pl-4 text-lg leading-relaxed text-stone-700">
            {m.text}
          </blockquote>
        </section>
      )}
      {m.hasRecording && (
        <section className="mt-10 space-y-4">
          <h2 className="font-serif text-xl">Recording</h2>
          <RecordingMock m={m} />
          <h2 className="pt-4 font-serif text-xl">Transcript</h2>
          <TranscriptPending />
        </section>
      )}
    </main>
  );
}
