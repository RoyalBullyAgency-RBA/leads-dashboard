// Who is signed in. The auth server's session lives in two cookies the page's own scripts can't
// read: the access token, which acts as the person on the database, and the refresh token, which
// gets a new access token once that one is refused. Only the server reads or sets them.
import {
  deleteCookie,
  getCookie,
  getRequestProtocol,
  setCookie,
} from "@tanstack/react-start/server";

import { dbAs, type Db } from "./db";
import { serverEnv } from "./env";

const ACCESS = "ld-access";
const REFRESH = "ld-refresh";

/** How long the browser keeps the cookies, in seconds: the most a browser allows. */
const KEPT = 400 * 24 * 60 * 60;

/** A session the auth server gave: what the cookies hold. */
export type Tokens = { access_token: string; refresh_token: string };

/** Someone signed in, and a database client acting as them. */
export type Person = {
  id: string;
  email: string;
  db: Db;
};

type User = { id: string; email?: string | undefined };

const person = (user: User, access: string): Person => ({
  id: user.id,
  email: user.email ?? "",
  db: dbAs(access),
});

/** What the auth server answers a call with when it fails. */
type AuthFailure = { message: string; status?: number | undefined; code?: string | undefined };

/**
 * Whether the auth server turned this request down, as it does a wrong password or a token that's
 * expired or signed out, rather than failing to answer it. Only a refusal means "not signed in".
 */
export const refused = (failure: AuthFailure): boolean =>
  failure.status !== undefined && failure.status >= 400 && failure.status < 500;

/** A client for the auth server before anyone is signed in, as the browser's would be. */
export const nobody = (): Db => dbAs(serverEnv().SUPABASE_PUBLISHABLE_KEY);

function keep(tokens: Tokens) {
  const options = {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: getRequestProtocol({ xForwardedProto: true }) === "https",
    maxAge: KEPT,
  } satisfies Parameters<typeof setCookie>[2];
  setCookie(ACCESS, tokens.access_token, options);
  setCookie(REFRESH, tokens.refresh_token, options);
}

function forget() {
  deleteCookie(ACCESS, { path: "/" });
  deleteCookie(REFRESH, { path: "/" });
}

/** Starts the session the auth server gave at sign-in. */
export const startSession = keep;

/** Who holds this request's session, or null when nobody does, or it's ended. */
export async function signedIn(): Promise<Person | null> {
  const access = getCookie(ACCESS);
  if (access) {
    const { data, error } = await dbAs(access).auth.getUser(access);
    if (!error) return person(data.user, access);
    if (!refused(error)) throw new Error(error.message);
  }
  const refresh = getCookie(REFRESH);
  if (!refresh) {
    forget();
    return null;
  }
  const { data, error } = await nobody().auth.refreshSession({ refresh_token: refresh });
  if (error && !refused(error)) throw new Error(error.message);
  if (error || !data.session || !data.user) {
    forget();
    return null;
  }
  keep(data.session);
  return person(data.user, data.session.access_token);
}

/** Whoever holds this request's session. Throws when nobody does, so the page asks them to sign in again. */
export async function someone(): Promise<Person> {
  const person = await signedIn();
  if (!person) throw new Error("You're signed out. Sign in again.");
  return person;
}

/** Ends this request's session, on the auth server and in the browser. */
export async function endSession(): Promise<void> {
  const access = getCookie(ACCESS);
  forget();
  if (!access) return;
  const { error } = await nobody().auth.admin.signOut(access, "local");
  // A session the auth server already refuses is ended as it is.
  if (error && !refused(error)) throw new Error(error.message);
}
