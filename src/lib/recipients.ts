import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { CHANNELS, type Channel } from "@/lib/channels";
import { digits, isEmailAddress } from "@/lib/contacts";

// The generated Database types aren't kept in step with the migrations.
const db = () => supabase as unknown as SupabaseClient;

export type RecipientRow = {
  id: string;
  client_id: string | null;
  name: string;
  how: "email" | "text";
  address: string;
  channels: Channel[];
  switched_on: boolean;
  created_at: string;
};

export type RecipientInput = Pick<RecipientRow, "name" | "how" | "address" | "channels">;

export function globalRecipients(rows: RecipientRow[]): RecipientRow[] {
  return oldestFirst(rows.filter((r) => r.client_id === null));
}

function oldestFirst(rows: RecipientRow[]): RecipientRow[] {
  return [...rows]
    .sort((a, b) => {
      const byCreated = a.created_at.localeCompare(b.created_at);
      return byCreated !== 0 ? byCreated : a.name.localeCompare(b.name);
    })
    .map((r) => ({ ...r, channels: inOrder(r.channels) }));
}

export type GlobalRecipientOffRow = { client_id: string; recipient_id: string };

export type ClientRecipients = {
  own: RecipientRow[];
  fromGlobal: { recipient: RecipientRow; offHere: boolean }[];
};

export function clientRecipients(
  rows: RecipientRow[],
  offs: GlobalRecipientOffRow[],
  clientId: string,
): ClientRecipients {
  const offHere = new Set(offs.filter((o) => o.client_id === clientId).map((o) => o.recipient_id));
  return {
    own: oldestFirst(rows.filter((r) => r.client_id === clientId)),
    fromGlobal: globalRecipients(rows).map((recipient) => ({
      recipient,
      offHere: offHere.has(recipient.id),
    })),
  };
}

function inOrder(channels: readonly Channel[]): Channel[] {
  return CHANNELS.filter((c) => channels.includes(c));
}

export function channelsText(channels: readonly Channel[]): string {
  const named = inOrder(channels);
  return named.length === CHANNELS.length ? "every Channel" : named.join(", ");
}

export function recipientProblem({ name, how, address, channels }: RecipientInput): string | null {
  if (name.trim() === "") return "Type a name.";
  const typed = address.trim();
  if (how === "email") {
    if (typed === "") return "Type an email address.";
    if (!isEmailAddress(typed)) return "That isn't an email address.";
  } else {
    if (typed === "") return "Type a phone number.";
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

export async function addRecipient({
  clientId,
  ...input
}: RecipientInput & { clientId: string | null }) {
  const row = clientId === null ? saved(input) : { client_id: clientId, ...saved(input) };
  const { error } = await db().from("recipients").insert(row);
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

// The database refuses to remove a Global one.
export async function removeRecipient(id: string) {
  const { error } = await db().from("recipients").delete().eq("id", id);
  if (error) throw error;
}

export async function listGlobalRecipientsOff(): Promise<GlobalRecipientOffRow[]> {
  const { data, error } = await db()
    .from("global_recipients_off")
    .select("client_id, recipient_id");
  if (error) throw error;
  return (data as GlobalRecipientOffRow[] | null) ?? [];
}

export async function switchGlobalRecipientForClient({
  clientId,
  recipientId,
  off,
}: {
  clientId: string;
  recipientId: string;
  off: boolean;
}) {
  const table = db().from("global_recipients_off");
  const { error } = await (off
    ? table.insert({ client_id: clientId, recipient_id: recipientId })
    : table.delete().eq("client_id", clientId).eq("recipient_id", recipientId));
  if (error) throw error;
}
