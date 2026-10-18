// A signed-in browser with canned CallSling deliveries. Every request to the Supabase project is
// answered here, so a test needs no account and nothing reaches the live backend.
import type { Page } from "@playwright/test";

const PROJECT_REF = "qvlbxkbnzshkpoogcdil";

export type FakeDelivery = {
  id: string;
  received_at: string;
  content_type: string;
  body: string;
  payload: unknown;
};

export function fakeDelivery(id: string, payload: unknown, receivedAt: string): FakeDelivery {
  return {
    id,
    received_at: receivedAt,
    content_type: "application/json",
    body: JSON.stringify(payload),
    payload,
  };
}

export async function signedInWith(page: Page, deliveries: FakeDelivery[]): Promise<void> {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    role: "authenticated",
    email: "stefan@example.com",
    user_metadata: { full_name: "Stefan" },
    app_metadata: {},
  };
  await page.route(`https://${PROJECT_REF}.supabase.co/**`, (route) => {
    const url = route.request().url();
    if (url.includes("/rest/v1/callsling_deliveries")) {
      // Paged like PostgREST: the app reads 1000 at a time until a page comes back short.
      const params = new URL(url).searchParams;
      const offset = Number(params.get("offset") ?? 0);
      const limit = Number(params.get("limit") ?? deliveries.length);
      return route.fulfill({ json: deliveries.slice(offset, offset + limit) });
    }
    if (url.includes("/auth/v1/user")) return route.fulfill({ json: user });
    return route.fulfill({ json: {} });
  });
  // Anything else leaving the browser is refused, except the dev server and the app's web font.
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => {
    const url = route.request().url();
    if (url.startsWith(`https://${PROJECT_REF}.supabase.co/`)) return route.fallback();
    if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url)) return route.continue();
    return route.abort();
  });
  const session = {
    access_token: "fake",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "fake",
    user,
  };
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    `sb-${PROJECT_REF}-auth-token`,
    JSON.stringify(session),
  ] as const);
}
