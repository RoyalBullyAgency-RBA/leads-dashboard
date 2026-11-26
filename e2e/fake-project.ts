// The browser tests' dev server is built against this project instead of the one in .env, so the
// app it serves can't reach the live backend from any browser: `.invalid` never resolves (RFC 2606).

export const FAKE_PROJECT_REF = "fake";
export const FAKE_SUPABASE_URL = `https://${FAKE_PROJECT_REF}.supabase.invalid`;

/** Vite reads these before .env, which can't override them. */
export const fakeProjectEnv = {
  VITE_SUPABASE_URL: FAKE_SUPABASE_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fake",
  VITE_SUPABASE_PROJECT_ID: FAKE_PROJECT_REF,
  SUPABASE_URL: FAKE_SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fake",
  SUPABASE_PROJECT_ID: FAKE_PROJECT_REF,
};
