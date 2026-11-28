// The gateway's JWT check also passes the project's public key.

export type Caller = { email: string | null; staff: boolean } | null;
export type WhoIs = (token: string) => Promise<Caller>;

export type Refusal = { status: 401 | 403; error: string };

export const SIGN_IN_FIRST: Refusal = { status: 401, error: "Sign in first" };
export const STAFF_ONLY: Refusal = { status: 403, error: "Only Royal Bully staff can do this." };

export async function staffCaller(
  request: Request,
  whoIs: WhoIs,
): Promise<{ email: string | null } | Refusal> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const caller = token ? await whoIs(token) : null;
  if (!caller) return SIGN_IN_FIRST;
  if (!caller.staff) return STAFF_ONLY;
  return { email: caller.email };
}

export const isRefusal = (answer: { email: string | null } | Refusal): answer is Refusal =>
  "status" in answer;
