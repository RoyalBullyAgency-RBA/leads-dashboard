// PROTOTYPE: small pieces the variants share. Layout is deliberately not shared.
import { Ban, Inbox, Pause, Play, ShieldAlert } from "lucide-react";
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
        email: email || "you@example.com",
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

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-lg bg-[var(--accent-solid)] text-white",
        className,
      )}
    >
      <Inbox className="size-[55%]" strokeWidth={2} />
    </span>
  );
}

export function SampleNote({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "rounded-md px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 ring-1 ring-zinc-200",
        className,
      )}
    >
      Sample data
    </span>
  );
}

export function FlagChip({ flag }: { flag: Flag }) {
  const label = flagLabel(flag);
  if (!label) return null;
  const Icon = flag === "blocked" ? Ban : ShieldAlert;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1",
        flag === "blocked"
          ? "bg-red-50 text-red-700 ring-red-100"
          : "bg-zinc-100 text-zinc-600 ring-zinc-200",
      )}
    >
      <Icon className="size-3" />
      {label}
    </span>
  );
}

// A fake player: the real one would play CallSling's recording.
export function RecordingMock({ m }: { m: SampleMessage }) {
  const [playing, setPlaying] = useState(false);
  if (!m.hasRecording) return null;
  const bars = Array.from({ length: 48 }, (_, i) => 20 + ((i * 53 + m.id.length * 17) % 70));
  return (
    <div className="flex items-center gap-3 rounded-lg bg-zinc-50 p-3 ring-1 ring-zinc-200">
      <button
        onClick={() => setPlaying((p) => !p)}
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-solid)] text-white"
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? <Pause className="size-3.5" /> : <Play className="ml-0.5 size-3.5" />}
      </button>
      <div className="flex h-7 flex-1 items-center gap-[2px]">
        {bars.map((h, i) => (
          <span
            key={i}
            style={{ height: `${h}%` }}
            className={cn(
              "w-full rounded-full",
              playing && i < 14 ? "bg-[var(--accent-solid)]" : "bg-zinc-300",
            )}
          />
        ))}
      </div>
      <span className="text-xs tabular-nums text-zinc-500">{fmtDuration(m.durationSec)}</span>
    </div>
  );
}

export function TranscriptPending() {
  return (
    <p className="text-sm text-zinc-500">
      Transcript will appear here once transcription is switched on.
    </p>
  );
}
