// PROTOTYPE, throwaway: small pieces the three Client view variants share. Layout is not shared.
import { CircleCheck, CircleHelp, PhoneMissed } from "lucide-react";
import type { Message } from "@/lib/messages";
import { formatCentral, formatDuration } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { IMPORT_FILE, isImported } from "@/prototype/callsling-import/fake-imports";

export type ViewProps = {
  clientId: string;
  messages: Message[];
  sourceOf: (message: Message) => string;
};

// CallSling's own statuses, read as three kinds. Its values are mixed; empty is "unknown".
export type CallKind = "answered" | "missed" | "unknown";

export function kindOf(message: Message): CallKind {
  const status = (message.status ?? "").toLowerCase();
  if (status === "completed" || status === "recording") return "answered";
  if (["missed", "no-answer", "busy", "failed"].includes(status)) return "missed";
  return "unknown";
}

export function StatusPill({ message }: { message: Message }) {
  const kind = kindOf(message);
  const Icon = kind === "answered" ? CircleCheck : kind === "missed" ? PhoneMissed : CircleHelp;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        kind === "answered" && "bg-emerald-50 text-emerald-800",
        kind === "missed" && "bg-rose-50 text-rose-800",
        kind === "unknown" && "bg-zinc-100 text-zinc-600",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {kind === "answered" ? "Answered" : kind === "missed" ? "Missed" : "Unknown"}
      {message.status && kind !== "unknown" && message.status.toLowerCase() !== kind && (
        <span className="font-normal opacity-70">({message.status})</span>
      )}
    </span>
  );
}

export function phone(e164: string | null): string {
  if (!e164) return "No number";
  const d = e164.replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : e164;
}

export function when(message: Message): string {
  return formatCentral(message.at);
}

export function length(message: Message): string {
  return message.durationSec ? formatDuration(message.durationSec) : "";
}

// Where the shown version of a call came from: the webhook (live) or the CSV import.
export function origin(message: Message): "imported" | "live" {
  return isImported(message.deliveryId) ? "imported" : "live";
}

export function originText(message: Message): string {
  return origin(message) === "imported"
    ? `Imported from ${IMPORT_FILE}`
    : "Came in live from CallSling's webhook";
}

// PROTOTYPE assumption: one caller number is one Lead. Who counts as the same person is #8, open.
export type Lead = {
  key: string;
  number: string | null;
  messages: Message[];
  first: Message;
  last: Message;
  sources: string[];
  missedSinceAnswer: number;
};

export function leadsOf(messages: Message[], sourceOf: (m: Message) => string): Lead[] {
  const byCaller = new Map<string, Message[]>();
  for (const message of messages) {
    const key = message.callerNumber ?? `none:${message.key}`;
    byCaller.set(key, [...(byCaller.get(key) ?? []), message]);
  }
  return [...byCaller.entries()]
    .map(([key, list]) => {
      const sorted = [...list].sort((a, b) => b.at.getTime() - a.at.getTime());
      let missedSinceAnswer = 0;
      for (const m of sorted) {
        if (kindOf(m) === "answered") break;
        if (kindOf(m) === "missed") missedSinceAnswer++;
      }
      return {
        key,
        number: sorted[0]!.callerNumber,
        messages: sorted,
        first: sorted[sorted.length - 1]!,
        last: sorted[0]!,
        sources: [...new Set(sorted.map(sourceOf))],
        missedSinceAnswer,
      };
    })
    .sort((a, b) => b.last.at.getTime() - a.last.at.getTime());
}

const DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

export function dayOf(date: Date): string {
  return DAY.format(date);
}

// "Now" for the prototype is the last day of the made-up export, so the numbers look current.
export const NOW = new Date("2026-10-19T12:00:00Z");
export const DAY_MS = 86_400_000;

// Variant E (#39, 2026-10-20): a Lead's contact state, the story "Last call missed" didn't tell.
// A missed call followed by an answered one means contact was made, so it counts as reached.
// "Reached" only knows answered calls through CallSling: a call back from the Client's own phone
// isn't seen.
export type Contact = "answered" | "recovered" | "not-reached" | "unknown";

export const CONTACT_LABEL: Record<Contact, string> = {
  answered: "Answered",
  recovered: "Missed, then reached",
  "not-reached": "Not reached yet",
  unknown: "Status unknown",
};

export function contactOf(lead: Lead): Contact {
  const known = lead.messages.filter((m) => kindOf(m) !== "unknown");
  if (known.length === 0) return "unknown";
  if (kindOf(known[0]!) === "missed") return "not-reached";
  return known.some((m) => kindOf(m) === "missed") ? "recovered" : "answered";
}

// A missed call with an answered call after it, from the same Lead.
export function reachedLater(lead: Lead, message: Message): boolean {
  return (
    kindOf(message) === "missed" &&
    lead.messages.some((m) => kindOf(m) === "answered" && m.at.getTime() > message.at.getTime())
  );
}

export function ContactChip({ contact }: { contact: Contact }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium",
        contact === "answered" && "bg-emerald-600 text-white",
        contact === "recovered" &&
          "bg-emerald-100 text-emerald-900 ring-1 ring-inset ring-emerald-300",
        contact === "not-reached" && "bg-rose-600 text-white",
        contact === "unknown" && "bg-zinc-200 text-zinc-700",
      )}
    >
      {CONTACT_LABEL[contact]}
    </span>
  );
}
