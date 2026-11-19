// A call's transcripts as the app keeps them (#233, supabase/migrations/*_call_transcripts.sql): one
// per call and source, a named file (Michael's sheet) or a model (#235). The browser only reads
// them; the Lead's "From the calls" slot shows them.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Message } from "@/lib/messages";

const db = () => supabase as unknown as SupabaseClient;

export type Transcript = {
  call_id: string;
  source: string;
  source_kind: "file" | "model";
  // A model's revision; null for a file.
  source_version: string | null;
  text: string;
  // When the source made it, where it says.
  transcribed_at: string | null;
  stored_at: string;
};

const COLUMNS = "call_id, source, source_kind, source_version, text, transcribed_at, stored_at";
// Call IDs per read, so the address stays short whatever a Lead holds.
const CHUNK = 100;

// A call's CallSling ID, from its key; a text has none.
export function callIdOf(message: Message): string | null {
  return message.channel === "call" && message.key.startsWith("call:")
    ? message.key.slice("call:".length)
    : null;
}

// The transcripts of these calls. A Lead's calls hold a few each, far under a read's 1000 rows.
export async function transcriptsFor(callIds: string[]): Promise<Transcript[]> {
  const all: Transcript[] = [];
  for (let i = 0; i < callIds.length; i += CHUNK) {
    const { data, error } = await db()
      .from("call_transcripts")
      .select(COLUMNS)
      .in("call_id", callIds.slice(i, i + CHUNK))
      .order("call_id")
      .order("source");
    if (error) throw error;
    all.push(...((data as Transcript[] | null) ?? []));
  }
  return all;
}

// Each call that has a transcript, in the order given, with its transcripts: a file's before a
// model's, then by name.
export function transcriptsByCall(
  messages: Message[],
  transcripts: Transcript[],
): { call: Message; transcripts: Transcript[] }[] {
  const byCall = new Map<string, Transcript[]>();
  for (const t of transcripts) byCall.set(t.call_id, [...(byCall.get(t.call_id) ?? []), t]);
  const out: { call: Message; transcripts: Transcript[] }[] = [];
  for (const call of messages) {
    const id = callIdOf(call);
    const found = id ? byCall.get(id) : undefined;
    if (!found) continue;
    const sorted = [...found].sort(
      (a, b) =>
        Number(a.source_kind === "model") - Number(b.source_kind === "model") ||
        a.source.localeCompare(b.source),
    );
    out.push({ call, transcripts: sorted });
  }
  return out;
}

const DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "short",
  day: "numeric",
});

// "From the file Sheet.xlsx", or "From the model Name (revision), transcribed Nov 19".
export function sourceLabel(t: Transcript): string {
  if (t.source_kind === "file") return `From the file ${t.source}`;
  const at = t.transcribed_at ? new Date(t.transcribed_at) : null;
  return [
    `From the model ${t.source}`,
    t.source_version ? ` (${t.source_version})` : "",
    at && !Number.isNaN(at.getTime()) ? `, transcribed ${DAY.format(at)}` : "",
  ].join("");
}
