import { supabase } from "@/integrations/supabase/client";
import { invokeFunction, textIn } from "@/lib/callsling";
import { oneOf } from "@/lib/one-of";

export type StaffMember = {
  user_id: string;
  email: string;
  added_at: string;
  added_by: string | null;
};

async function isStaff(): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_staff");
  if (error) throw error;
  return data;
}

// Asked once per account, not on every page change; the database checks every request anyway.
let known: { userId: string; staff: boolean } | null = null;

export async function staffCheck(userId: string): Promise<boolean> {
  if (known?.userId !== userId) known = { userId, staff: await isStaff() };
  return known.staff;
}

export function forgetStaffCheck(): void {
  known = null;
}

export async function listStaff(): Promise<StaffMember[]> {
  const { data, error } = await supabase
    .from("staff")
    .select("user_id, email, added_at, added_by")
    .order("email");
  if (error) throw error;
  return data;
}

// The database refuses removing yourself by removing nothing, so nothing removed is an error.
export async function removeStaff(userId: string): Promise<void> {
  const { data, error } = await supabase
    .from("staff")
    .delete()
    .eq("user_id", userId)
    .select("user_id");
  if (error) throw error;
  if (data.length === 0) throw new Error("Nobody was removed. You can't remove yourself.");
}

const STAFF_ADD_OUTCOMES = ["added", "already", "created", "invited", "reinvited"] as const;
export type StaffAddOutcome = (typeof STAFF_ADD_OUTCOMES)[number];

export async function addStaff(email: string, password: string): Promise<StaffAddOutcome> {
  const answer = await invokeFunction("staff-add", {
    method: "POST",
    body: password === "" ? { email } : { email, password },
  });
  const outcome = textIn(answer, "outcome");
  if (outcome === "") throw new Error("The staff-add function answered with nothing");
  return oneOf(STAFF_ADD_OUTCOMES, outcome);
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
