import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { inviteDelivery, localInviteKey, serverEnv } from "@/server/env";

const managed = "synthetic-managed-service-key";
const preferred = "synthetic-preferred-server-key";

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://hosted.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "unused-publishable-key");
  vi.stubEnv("SUPABASE_SECRET_KEY", undefined);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", managed);
  vi.stubEnv("LOCAL_SUPABASE_SECRET_KEY", undefined);
});
afterEach(() => vi.unstubAllEnvs());

it("uses the managed key only for hosted mail and keeps it out of ordinary settings", () => {
  expect(inviteDelivery()).toEqual({
    key: managed,
    redirectTo: "https://royal-bully-lead-hub.lovable.app/reset-password",
  });
  expect(localInviteKey).toThrow();
  expect(serverEnv()).toEqual({
    SUPABASE_URL: "https://hosted.invalid",
    SUPABASE_PUBLISHABLE_KEY: "unused-publishable-key",
  });
});

it("prefers the configured secret and rejects a malformed explicit override", () => {
  vi.stubEnv("SUPABASE_SECRET_KEY", preferred);
  expect(inviteDelivery().key).toBe(preferred);
  vi.stubEnv("SUPABASE_SECRET_KEY", "short");
  expect(inviteDelivery).toThrow();
});

it("never falls back to a local key for hosted mail", () => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", undefined);
  vi.stubEnv("LOCAL_SUPABASE_SECRET_KEY", "synthetic-isolated-key");
  expect(inviteDelivery).toThrow();
});

it("does not use either hosted key on loopback or insecure remote origins", () => {
  vi.stubEnv("SUPABASE_SECRET_KEY", preferred);
  vi.stubEnv("APP_PORT", "4000");
  vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:54321");
  expect(inviteDelivery).toThrow();
  vi.stubEnv("LOCAL_SUPABASE_SECRET_KEY", "synthetic-isolated-key");
  expect(inviteDelivery().key).toBe("synthetic-isolated-key");
  vi.stubEnv("SUPABASE_URL", "http://hosted.invalid");
  expect(inviteDelivery).toThrow();
});
