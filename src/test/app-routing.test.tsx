import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, rootRouteId } from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { routeTree } from "@/routeTree.gen";

type FakeSession = { user: { id: string; email: string; user_metadata: Record<string, never> } };

const auth = vi.hoisted((): { session: FakeSession | null; staff: string[] } => ({
  session: null,
  staff: ["staff-user"],
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: auth.session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    },
    rpc: (name: string) => {
      const user = auth.session?.user.id ?? "";
      return Promise.resolve(
        name === "is_staff"
          ? { data: auth.staff.includes(user), error: null }
          : { data: null, error: { message: `rpc/${name} isn't mocked` } },
      );
    },
  },
}));

function routerAt(path: string) {
  return createRouter({
    routeTree,
    context: { queryClient: new QueryClient() },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
}

// Match and load routes without rendering: jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  beforeEach(() => {
    auth.session = null;
  });

  it("matches a page for / instead of falling back to not found", () => {
    const matches = routerAt("/").matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("sends a signed-out visit to the Clients list to the entry page", async () => {
    const router = routerAt("/clients");

    await router.load();

    expect(router.state.location.pathname).toBe("/");
  });

  it("sends a signed-out visit to the CallSling page to the entry page", async () => {
    const router = routerAt("/callsling");

    await router.load();

    expect(router.state.location.pathname).toBe("/");
  });

  it("lets a signed-in visit to the Clients list through", async () => {
    auth.session = { user: { id: "staff-user", email: "stefan@example.com", user_metadata: {} } };
    const router = routerAt("/clients");

    await router.load();

    expect(router.state.location.pathname).toBe("/clients");
    const page = router.state.matches.at(-1);
    expect(page?.routeId).toBe("/_authed/clients/");
    expect(page?.status).toBe("success");
    expect(page?.context).toMatchObject({ session: auth.session, staff: true });
  });

  it("lets an account not on the staff list in as not staff, so its page says so", async () => {
    auth.session = { user: { id: "other-user", email: "stranger@example.com", user_metadata: {} } };
    const router = routerAt("/clients");

    await router.load();

    expect(router.state.location.pathname).toBe("/clients");
    expect(router.state.matches.at(-1)?.context).toMatchObject({ staff: false });
  });

  it("takes a signed-in visit to the entry page straight to the Clients list", async () => {
    auth.session = { user: { id: "staff-user", email: "stefan@example.com", user_metadata: {} } };
    const router = routerAt("/");

    await router.load();

    expect(router.state.location.pathname).toBe("/clients");
  });

  it("takes the old messages address to the Clients list", async () => {
    auth.session = { user: { id: "staff-user", email: "stefan@example.com", user_metadata: {} } };
    const router = routerAt("/dashboard");

    await router.load();

    expect(router.state.location.pathname).toBe("/clients");
  });
});
