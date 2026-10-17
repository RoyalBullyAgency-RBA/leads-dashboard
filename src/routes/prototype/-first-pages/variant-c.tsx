// PROTOTYPE variant C: a separate welcome page before sign-in; dark app with today's numbers
// up top, one column per campaign, and the detail in a pop-up over the board.
import {
  ArrowRight,
  LogOut,
  MessageSquareText,
  Phone,
  PhoneMissed,
  ShieldAlert,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  CAMPAIGNS,
  MESSAGES,
  NOW,
  byCampaign,
  fmtDay,
  fmtDuration,
  fmtTime,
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

export const name = "Welcome page, dark board";

export function VariantC({ signedIn = false }: { signedIn?: boolean }) {
  const auth = useFakeAuth("welcome", signedIn);
  if (auth.screen === "app" && auth.user) return <App user={auth.user} onSignOut={auth.signOut} />;
  if (auth.screen === "welcome")
    return (
      <Welcome
        onSignIn={() => auth.setScreen("signin")}
        onSignUp={() => auth.setScreen("signup")}
      />
    );
  return (
    <Auth
      signup={auth.screen === "signup"}
      onSwitch={() => auth.setScreen(auth.screen === "signup" ? "signin" : "signup")}
      onBack={() => auth.setScreen("welcome")}
      onDone={auth.signIn}
    />
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0b0d12] text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(ellipse at 50% 30%, black, transparent 70%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[-20rem] size-[44rem] -translate-x-1/2 rounded-full bg-amber-500/15 blur-3xl"
      />
      <div className="relative">{children}</div>
    </div>
  );
}

function Welcome({ onSignIn, onSignUp }: { onSignIn: () => void; onSignUp: () => void }) {
  return (
    <Shell>
      <header className="mx-auto flex max-w-6xl items-center gap-3 px-8 py-7">
        <BrandMark tone="light" />
        <span className="font-semibold tracking-tight">Royal Bully Leads</span>
        <button onClick={onSignIn} className="ml-auto text-sm text-white/70 hover:text-white">
          Sign in
        </button>
      </header>
      <main className="mx-auto flex max-w-6xl flex-col items-center px-8 pb-24 pt-24 text-center">
        <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-white/60 ring-1 ring-white/10">
          Royal Bully Agency · internal
        </span>
        <h1 className="mt-8 max-w-4xl text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
          Every call, every text,
          <br />
          <span className="bg-gradient-to-r from-amber-200 to-amber-500 bg-clip-text text-transparent">
            every client.
          </span>
        </h1>
        <p className="mt-6 max-w-xl text-lg text-white/60">
          One place for the team to see what reached each client today, by campaign, with the
          recordings.
        </p>
        <div className="mt-10 flex gap-3">
          <button
            onClick={onSignIn}
            className="flex items-center gap-2 rounded-full bg-amber-400 px-6 py-3 font-medium text-slate-950 hover:bg-amber-300"
          >
            Sign in <ArrowRight className="size-4" />
          </button>
          <button
            onClick={onSignUp}
            className="rounded-full px-6 py-3 font-medium text-white ring-1 ring-white/20 hover:bg-white/5"
          >
            Create account
          </button>
        </div>

        <div className="mt-20 grid w-full max-w-4xl grid-cols-3 gap-px overflow-hidden rounded-2xl bg-white/10 ring-1 ring-white/10">
          {[
            [String(CAMPAIGNS.length), "campaigns"],
            [String(MESSAGES.filter((m) => m.kind === "call").length), "calls this week"],
            [String(MESSAGES.filter((m) => m.kind === "text").length), "texts this week"],
          ].map(([n, l]) => (
            <div key={l} className="bg-[#0b0d12]/80 px-6 py-6">
              <p className="text-3xl font-semibold tabular-nums">{n}</p>
              <p className="mt-1 text-sm text-white/50">{l}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-white/30">Sample numbers</p>
      </main>
    </Shell>
  );
}

function Auth({
  signup,
  onSwitch,
  onBack,
  onDone,
}: {
  signup: boolean;
  onSwitch: () => void;
  onBack: () => void;
  onDone: (email: string, name?: string) => void;
}) {
  const [nameV, setName] = useState("");
  const [email, setEmail] = useState("");
  const field =
    "h-11 w-full rounded-lg bg-white/5 px-3.5 text-sm text-white ring-1 ring-white/10 placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-amber-400";
  return (
    <Shell>
      <div className="flex min-h-screen flex-col items-center justify-center px-6">
        <button onClick={onBack} className="mb-10 flex items-center gap-3">
          <BrandMark tone="light" />
          <span className="font-semibold tracking-tight">Royal Bully Leads</span>
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onDone(email, nameV || undefined);
          }}
          className="w-full max-w-sm space-y-4 rounded-2xl bg-white/[0.04] p-8 ring-1 ring-white/10 backdrop-blur"
        >
          <h1 className="text-xl font-semibold">{signup ? "Create your account" : "Sign in"}</h1>
          {signup && (
            <input
              className={field}
              placeholder="Full name"
              value={nameV}
              onChange={(e) => setName(e.target.value)}
            />
          )}
          <input
            className={field}
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input className={field} type="password" placeholder="Password" />
          <button
            type="submit"
            className="h-11 w-full rounded-lg bg-amber-400 font-medium text-slate-950 hover:bg-amber-300"
          >
            {signup ? "Create account" : "Sign in"}
          </button>
          <p className="text-center text-sm text-white/50">
            {signup ? "Have an account? " : "No account yet? "}
            <button
              type="button"
              onClick={onSwitch}
              className="text-amber-300 hover:text-amber-200"
            >
              {signup ? "Sign in" : "Create one"}
            </button>
          </p>
        </form>
        <p className="mt-8 text-xs text-white/30">Prototype: any details work. Nothing is saved.</p>
      </div>
    </Shell>
  );
}

function App({ user, onSignOut }: { user: FakeUser; onSignOut: () => void }) {
  const [open, setOpen] = useState<SampleMessage | null>(null);
  const groups = byCampaign(MESSAGES);
  const today = MESSAGES.filter((m) => fmtDay(m.at) === "Today");
  const stats = [
    { label: "Calls today", value: today.filter((m) => m.kind === "call").length, icon: Phone },
    { label: "Answered", value: today.filter((m) => m.status === "completed").length, icon: Phone },
    {
      label: "Texts today",
      value: today.filter((m) => m.kind === "text").length,
      icon: MessageSquareText,
    },
    { label: "Flagged", value: today.filter((m) => m.flag).length, icon: ShieldAlert },
  ];

  return (
    <div className="flex h-screen flex-col bg-[#0b0d12] text-white">
      <header className="flex items-center gap-3 border-b border-white/10 px-6 py-4">
        <BrandMark tone="light" className="size-8" />
        <span className="font-semibold tracking-tight">Royal Bully Leads</span>
        <SampleNote className="ml-2 bg-fuchsia-500/20 text-fuchsia-200" />
        <span className="ml-auto text-sm text-white/50">{user.email}</span>
        <button
          onClick={onSignOut}
          className="rounded-md p-2 text-white/50 hover:bg-white/5 hover:text-white"
          aria-label="Sign out"
        >
          <LogOut className="size-4" />
        </button>
      </header>

      <div className="grid grid-cols-2 gap-3 px-6 py-5 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs text-white/50">
              <s.icon className="size-3.5" /> {s.label}
            </div>
            <p className="mt-2 text-3xl font-semibold tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto px-6 pb-6">
        {groups.map((g) => (
          <section
            key={g.name}
            className="flex w-80 shrink-0 flex-col rounded-2xl bg-white/[0.03] ring-1 ring-white/10"
          >
            <header className="border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-medium">{g.name}</h2>
                <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-xs tabular-nums text-white/70">
                  {g.messages.length}
                </span>
              </div>
              <p className="text-xs text-white/40">{g.company}</p>
            </header>
            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {g.messages.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setOpen(m)}
                  className={cn(
                    "block w-full rounded-xl bg-white/[0.04] p-3 text-left ring-1 ring-white/5 transition hover:bg-white/[0.08] hover:ring-amber-400/40",
                    m.flag && "opacity-60",
                  )}
                >
                  <div className="flex items-center gap-2 text-sm">
                    {m.kind === "text" ? (
                      <MessageSquareText className="size-3.5 text-sky-300" />
                    ) : m.status === "completed" ? (
                      <Phone className="size-3.5 text-emerald-300" />
                    ) : (
                      <PhoneMissed className="size-3.5 text-white/40" />
                    )}
                    <span className="truncate font-medium">{m.callerName ?? m.callerPhone}</span>
                    <span className="ml-auto shrink-0 text-xs tabular-nums text-white/40">
                      {fmtTime(m.at)}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-white/50">
                    {m.text ??
                      `${statusLabel(m)}${m.durationSec ? ` · ${fmtDuration(m.durationSec)}` : ""} · ${m.location}`}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <FlagChip flag={m.flag} dark />
                    <span className="ml-auto text-[11px] text-white/30">{fmtDay(m.at)}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>

      {open && <Modal m={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Modal({ m, onClose }: { m: SampleMessage; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-[#13161d] p-6 text-white shadow-2xl ring-1 ring-white/10"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-wider text-white/40">
              {m.kind === "call" ? "Call" : "Text"} · {m.campaign} · {m.company}
            </p>
            <h2 className="mt-1 text-2xl font-semibold">{m.callerName ?? "Unknown caller"}</h2>
            <p className="text-sm tabular-nums text-white/60">
              {m.callerPhone} · {m.location}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-white/50 hover:bg-white/5"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="mt-3">
          <FlagChip flag={m.flag} dark />
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3 text-sm">
          {[
            ["When", fmtWhen(m.at)],
            ["Status", statusLabel(m)],
            ["Tracking", m.trackingNumber],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-white/[0.04] p-3">
              <p className="text-xs text-white/40">{k}</p>
              <p className="mt-0.5 font-medium">{v}</p>
            </div>
          ))}
        </div>
        {m.text && (
          <p className="mt-5 rounded-xl bg-white/[0.06] p-4 text-sm leading-relaxed">{m.text}</p>
        )}
        {m.hasRecording && (
          <div className="mt-5 space-y-3">
            <RecordingMock m={m} dark />
            <TranscriptPending dark />
          </div>
        )}
        <p className="mt-6 text-[11px] text-white/30">Sample data as of {fmtWhen(NOW)}</p>
      </div>
    </div>
  );
}
