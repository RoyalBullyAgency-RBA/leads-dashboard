// PROTOTYPE: small pieces the three variants share. Layout is deliberately not shared.
import { Ban, Crown, Pause, Play, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { fmtDuration, flagLabel, type Flag, type SampleMessage } from "./sample-data";

export type Screen = "welcome" | "signin" | "signup" | "app";

export interface FakeUser {
  name: string;
  email: string;
}

// Anyone can sign in or create an account for now (Stefan, 2026-10-17). Nothing is stored.
export function useFakeAuth(start: Screen, signedIn = false) {
  const [screen, setScreen] = useState<Screen>(signedIn ? "app" : start);
  const [user, setUser] = useState<FakeUser | null>(
    signedIn ? { name: "Stefan", email: "stefan@royalbully.net" } : null,
  );
  return {
    screen,
    setScreen,
    user,
    signIn(email: string, name?: string) {
      const local = email.split("@")[0] || "you";
      setUser({
        email: email || "you@royalbully.net",
        name: name || local.charAt(0).toUpperCase() + local.slice(1),
      });
      setScreen("app");
    },
    signOut() {
      setUser(null);
      setScreen(start);
    },
  };
}

export function BrandMark({
  className,
  tone = "dark",
}: {
  className?: string;
  tone?: "dark" | "light";
}) {
  return (
    <span
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-xl",
        tone === "dark"
          ? "bg-amber-400 text-slate-950"
          : "bg-white/10 text-amber-300 ring-1 ring-white/15",
        className,
      )}
    >
      <Crown className="size-[55%]" strokeWidth={2.25} />
    </span>
  );
}

export function SampleNote({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "rounded-full bg-fuchsia-100 px-2 py-0.5 text-[11px] font-medium text-fuchsia-800",
        className,
      )}
    >
      Sample data
    </span>
  );
}

export function FlagChip({ flag, dark }: { flag: Flag; dark?: boolean }) {
  const label = flagLabel(flag);
  if (!label) return null;
  const Icon = flag === "blocked" ? Ban : ShieldAlert;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        flag === "blocked"
          ? dark
            ? "bg-rose-500/15 text-rose-300"
            : "bg-rose-50 text-rose-700"
          : dark
            ? "bg-amber-500/15 text-amber-300"
            : "bg-amber-50 text-amber-800",
      )}
    >
      <Icon className="size-3" />
      {label}
    </span>
  );
}

// A fake player: the real one would play CallSling's recording.
export function RecordingMock({ m, dark }: { m: SampleMessage; dark?: boolean }) {
  const [playing, setPlaying] = useState(false);
  if (!m.hasRecording) return null;
  const bars = Array.from({ length: 48 }, (_, i) => 20 + ((i * 53 + m.id.length * 17) % 70));
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl p-3",
        dark ? "bg-white/5" : "bg-slate-50 ring-1 ring-slate-200",
      )}
    >
      <button
        onClick={() => setPlaying((p) => !p)}
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full",
          dark ? "bg-amber-400 text-slate-950" : "bg-slate-900 text-white",
        )}
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
      </button>
      <div className="flex h-8 flex-1 items-center gap-[2px]">
        {bars.map((h, i) => (
          <span
            key={i}
            style={{ height: `${h}%` }}
            className={cn(
              "w-full rounded-full",
              playing && i < 14
                ? dark
                  ? "bg-amber-300"
                  : "bg-slate-900"
                : dark
                  ? "bg-white/20"
                  : "bg-slate-300",
            )}
          />
        ))}
      </div>
      <span className={cn("text-xs tabular-nums", dark ? "text-white/60" : "text-slate-500")}>
        {fmtDuration(m.durationSec)}
      </span>
    </div>
  );
}

export function TranscriptPending({ dark }: { dark?: boolean }) {
  return (
    <p className={cn("text-sm italic", dark ? "text-white/50" : "text-slate-500")}>
      Transcript will appear here once transcription is switched on.
    </p>
  );
}
