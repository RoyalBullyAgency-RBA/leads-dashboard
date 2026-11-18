// The recipients (#115, spec #102 stories 47-49, 51, 57): who gets a Client's Messages, and the
// Global recipients, who get every Client's. Each has a name, how they are reached (email or text)
// with the address or number, the Channels they get, and on or off. The Global page adds and
// changes the Global recipients; a Client's own, and a Global one switched off for a Client, are
// #116's. Nothing is sent by these settings yet (#10): today's forward is still set on each Facade
// on our server. The database seeds Michael from the Global forward the server read found (#122)
// and logs every change in History, a Global recipient's under no Client. See
// supabase/migrations/*_global_recipients.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { digits, isEmailAddress } from "@/lib/contacts";

// The generated Database types don't know this table yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

// In the order the pages list them.
export const CHANNELS = ["call", "text", "email", "form", "chat"] as const;
export type Channel = (typeof CHANNELS)[number];

export type RecipientRow = {
  id: string;
  // null is a Global recipient.
  client_id: string | null;
  name: string;
  how: "email" | "text";
  // An email address, or a phone number for a text, as typed.
  address: string;
  channels: Channel[];
  switched_on: boolean;
  created_at: string;
};

// What the Global page saves for a recipient.
export type RecipientInput = Pick<RecipientRow, "name" | "how" | "address" | "channels">;

// The Global recipients, oldest first, so Michael stays at the top; each one's Channels in the
// usual order.
export function globalRecipients(rows: RecipientRow[]): RecipientRow[] {
  return rows
    .filter((r) => r.client_id === null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.name.localeCompare(b.name))
    .map((r) => ({ ...r, channels: inOrder(r.channels) }));
}

function inOrder(channels: readonly Channel[]): Channel[] {
  return CHANNELS.filter((c) => channels.includes(c));
}

// "every Channel", or the Channels named: "call, form".
export function channelsText(channels: readonly Channel[]): string {
  const named = inOrder(channels);
  return named.length === CHANNELS.length ? "every Channel" : named.join(", ");
}

// Why a recipient can't be saved as typed, or null if it can. The database checks the same shape.
export function recipientProblem({ name, how, address, channels }: RecipientInput): string | null {
  if (!name.trim()) return "Type a name.";
  const typed = address.trim();
  if (how === "email") {
    if (!typed) return "Type an email address.";
    if (!isEmailAddress(typed)) return "That isn't an email address.";
  } else {
    if (!typed) return "Type a phone number.";
    if (digits(typed).length < 10) return "A phone number needs at least 10 digits.";
  }
  if (channels.length === 0) return "Pick at least one Channel, or switch the recipient off.";
  return null;
}

export async function listRecipients(): Promise<RecipientRow[]> {
  const { data, error } = await db()
    .from("recipients")
    .select("id, client_id, name, how, address, channels, switched_on, created_at");
  if (error) throw error;
  return (data as RecipientRow[] | null) ?? [];
}

// Only the columns the browser may write, so a form started from a whole row sends no others.
function saved({ name, how, address, channels }: RecipientInput): RecipientInput {
  return { name: name.trim(), how, address: address.trim(), channels };
}

// The browser names no Client, so the database files it under Global, on.
export async function addGlobalRecipient(input: RecipientInput) {
  const { error } = await db().from("recipients").insert(saved(input));
  if (error) throw error;
}

export async function changeRecipient({ id, ...input }: RecipientInput & { id: string }) {
  const { error } = await db().from("recipients").update(saved(input)).eq("id", id);
  if (error) throw error;
}

export async function switchRecipient({ id, on }: { id: string; on: boolean }) {
  const { error } = await db().from("recipients").update({ switched_on: on }).eq("id", id);
  if (error) throw error;
}
