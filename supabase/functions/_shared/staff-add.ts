import { isRefusal, staffCaller, type WhoIs } from "./staff.ts";

export type StaffAddDeps = {
  whoIs: WhoIs;
  addExisting: (
    email: string,
    addedBy: string | null,
  ) => Promise<{ added: boolean; confirmed: boolean } | null>;
  create: (email: string, password: string) => Promise<void>;
  invite: (email: string, redirectTo: string | null) => Promise<void>;
};

export type StaffAddOutcome = "added" | "already" | "created" | "invited" | "reinvited";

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
  if (password !== "" && password.length < MIN_PASSWORD)
    return json(400, {
      error: `A password needs at least ${String(MIN_PASSWORD)} characters.`,
    });

  try {
    const existing = await deps.addExisting(email, caller.email);
    if (existing?.confirmed === true)
      return json(200, { outcome: existing.added ? "added" : "already" });
    if (existing) {
      // On the list now, but never accepted its invite: send it again.
      try {
        await deps.invite(email, request.headers.get("origin"));
      } catch (cause) {
        return json(500, {
          error: `${email} is on the staff list, but the invite wasn't sent: ${reasonOf(cause)}`,
        });
      }
      return json(200, { outcome: existing.added ? "invited" : "reinvited" });
    }

    if (password !== "") await deps.create(email, password);
    else await deps.invite(email, request.headers.get("origin"));
    const added = await deps.addExisting(email, caller.email);
    if (!added)
      return json(500, { error: `The account for ${email} was made but couldn't be found.` });
    return json(200, { outcome: password !== "" ? "created" : "invited" });
  } catch (cause) {
    return json(500, { error: `${email} wasn't added: ${reasonOf(cause)}` });
  }
}

function reasonOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  const message =
    typeof cause === "object" && cause !== null && "message" in cause ? cause.message : undefined;
  return String(message ?? cause);
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}
