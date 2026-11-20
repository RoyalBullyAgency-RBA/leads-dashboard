// Adding someone to the staff list from the Staff page (#241). A staff member gives an email, and
// optionally a password to hand the person. An account that already has the email is added as it
// is. Otherwise the account is created with that password, or, with none, invited by email: the
// invite's link signs them in, and later they sign in with an emailed link. Nobody else may add.
// Plain Web APIs only, so the edge function and the tests share it.
import { isRefusal, staffCaller, type WhoIs } from "./staff.ts";

export type StaffAddDeps = {
  whoIs: WhoIs;
  // Puts an existing account on the list by its email (public.add_staff()): whether it was new to
  // the list, or null when no account has the email.
  addExisting: (email: string, addedBy: string | null) => Promise<{ added: boolean } | null>;
  // Creates the account, its email confirmed, with the password given.
  create: (email: string, password: string) => Promise<void>;
  // Emails an invite whose link signs them in and lands at `redirectTo`, the app that sent it.
  invite: (email: string, redirectTo: string | null) => Promise<void>;
};

// What happened: added (an existing account), already (on the list before), created (with the
// password given) or invited (by email).
export type StaffAddOutcome = "added" | "already" | "created" | "invited";

export const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function handleStaffAdd(request: Request, deps: StaffAddDeps): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return json(405, { error: "Only POST is accepted" });

  const caller = await staffCaller(request, deps.whoIs);
  if (isRefusal(caller)) return json(caller.status, { error: caller.error });

  let sent: unknown;
  try {
    sent = await request.json();
  } catch {
    return json(400, { error: "The request isn't JSON" });
  }
  const fields = typeof sent === "object" && sent !== null ? (sent as Record<string, unknown>) : {};
  const email = typeof fields["email"] === "string" ? fields["email"].trim() : "";
  const password = typeof fields["password"] === "string" ? fields["password"] : "";
  if (!EMAIL.test(email)) return json(400, { error: "Type their email address." });
  if (password && password.length < MIN_PASSWORD)
    return json(400, { error: `A password needs at least ${MIN_PASSWORD} characters.` });

  try {
    const existing = await deps.addExisting(email, caller.email);
    if (existing) return json(200, { outcome: existing.added ? "added" : "already" });

    if (password) await deps.create(email, password);
    else await deps.invite(email, request.headers.get("origin"));
    const added = await deps.addExisting(email, caller.email);
    if (!added) return json(500, { error: `The account for ${email} was made but couldn't be found.` });
    return json(200, { outcome: password ? "created" : "invited" });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String((cause as { message?: unknown })?.message ?? cause);
    return json(500, { error: `${email} wasn't added: ${reason}` });
  }
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
}
