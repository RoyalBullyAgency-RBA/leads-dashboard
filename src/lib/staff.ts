// The staff list (#241, supabase/migrations/*_staff_only.sql): who may use the app. Staff read it
// and remove others here; adding goes through the staff-add function, which invites or creates
// the account.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { functionError } from "@/lib/callsling";

const db = () => supabase as unknown as SupabaseClient;

export type StaffMember = {
  user_id: string;
  email: string;
  added_at: string;
  added_by: string | null;
};

// Whether the signed-in account is on the staff list.
export async function isStaff(): Promise<boolean> {
  const { data, error } = await db().rpc("is_staff");
  if (error) throw error;
  return data === true;
}

export async function listStaff(): Promise<StaffMember[]> {
  const { data, error } = await db()
    .from("staff")
    .select("user_id, email, added_at, added_by")
    .order("email");
  if (error) throw error;
  return (data as StaffMember[] | null) ?? [];
}

// The database refuses removing yourself by removing nothing, so nothing removed is an error.
export async function removeStaff(userId: string): Promise<void> {
  const { data, error } = await db().from("staff").delete().eq("user_id", userId).select("user_id");
  if (error) throw error;
  if (!data?.length) throw new Error("Nobody was removed. You can't remove yourself.");
}

export type StaffAddOutcome = "added" | "already" | "created" | "invited" | "reinvited";

// Adds someone by email: an existing account as it is, otherwise a new one with the password
// given, or an emailed invite when there's none.
export async function addStaff(email: string, password: string): Promise<StaffAddOutcome> {
  const { data, error } = await db().functions.invoke<{ outcome: StaffAddOutcome }>("staff-add", {
    method: "POST",
    body: password ? { email, password } : { email },
  });
  if (error) throw await functionError("staff-add", error);
  if (!data?.outcome) throw new Error("The staff-add function answered with nothing");
  return data.outcome;
}

export function addedMessage(email: string, outcome: StaffAddOutcome): string {
  switch (outcome) {
    case "added":
      return `${email} already had an account and is now on the staff list.`;
    case "already":
      return `${email} is on the staff list already.`;
    case "created":
      return `${email} is added. Give them the password to sign in with.`;
    case "invited":
      return `${email} is added and has an invite in their email.`;
    case "reinvited":
      return `${email} is on the staff list and hadn't accepted their invite, so it's sent again.`;
  }
}
