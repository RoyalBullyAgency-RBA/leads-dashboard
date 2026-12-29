// The server's settings and secrets, read and checked in one place. Lint fails a read of
// `process` anywhere else in src/. Production's values are in Lovable's Secrets; the check and
// `node scripts/dev.ts` set this checkout's own database's instead.
import { z } from "zod";

const Env = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
});

/** Only the isolated app can auto-confirm test accounts. Never use a hosted key here. */
export function localInviteKey(): string {
  const url = new URL(serverEnv().SUPABASE_URL);
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Hosted invitations require a verified email delivery policy.");
  }
  return z.string().min(20).parse(process.env["LOCAL_SUPABASE_SECRET_KEY"]);
}

export type ServerEnv = z.infer<typeof Env>;

/** The server's settings, or an error that names each one missing or wrong. */
export function serverEnv(): ServerEnv {
  const read = Env.safeParse({
    SUPABASE_URL: process.env["SUPABASE_URL"],
    SUPABASE_PUBLISHABLE_KEY: process.env["SUPABASE_PUBLISHABLE_KEY"],
  });
  if (!read.success) {
    const wrong = read.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`The server's settings are missing or wrong: ${wrong}.`);
  }
  return read.data;
}

export function nativeInvites() {
  const url = new URL(serverEnv().SUPABASE_URL);
  return url.protocol === "https:";
}
export function inviteDelivery() {
  if (new URL(serverEnv().SUPABASE_URL).protocol === "https:")
    return {
      key: z
        .string()
        .min(20)
        .parse(process.env["SUPABASE_SECRET_KEY"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"]),
      redirectTo: "https://royal-bully-lead-hub.lovable.app/reset-password",
    };
  return {
    key: localInviteKey(),
    redirectTo:
      "http://127.0.0.1:" +
      z.coerce.number().int().positive().parse(process.env["APP_PORT"]) +
      "/reset-password",
  };
}
