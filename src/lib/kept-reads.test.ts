// A layout's beforeLoad asks the server once while the tab stays inside it, and again once the
// tab enters it anew or a save reads the page again: tested on a router with the app's own wiring.
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
} from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { forgetsWhenStale, Kept, KeptReads, type Seen } from "./kept-reads";

/** A tab the test hides and shows, as a person switching to another tab and back. */
function tab() {
  const events = new EventTarget();
  const seen: Seen & { visibilityState: DocumentVisibilityState } = {
    visibilityState: "visible",
    addEventListener: events.addEventListener.bind(events),
  };
  const show = (state: DocumentVisibilityState) => {
    seen.visibilityState = state;
    events.dispatchEvent(new Event("visibilitychange"));
  };
  return { seen, show };
}

/** A router with a layout whose beforeLoad reads through a kept read, and the reads it made. */
function team(seen: Seen = tab().seen) {
  const reads = new KeptReads();
  const who = reads.kept<string>();
  const asked: string[] = [];
  const root = createRootRoute({ component: Outlet });
  const signIn = createRoute({ getParentRoute: () => root, path: "/sign-in" });
  const layout = createRoute({
    getParentRoute: () => root,
    id: "_team",
    beforeLoad: async ({ cause }) => ({
      who: await who.read("", cause, () => {
        asked.push(cause);
        return Promise.resolve(`Stefan ${asked.length}`);
      }),
    }),
    component: Outlet,
  });
  const dashboard = createRoute({ getParentRoute: () => layout, path: "/dashboard" });
  const account = createRoute({ getParentRoute: () => layout, path: "/account" });
  // A page whose read fails, as one does when the person's session ended.
  const broken = createRoute({
    getParentRoute: () => layout,
    path: "/team",
    loader: () => Promise.reject(new Error("You're signed out. Sign in again.")),
  });
  const router = createRouter({
    routeTree: root.addChildren([signIn, layout.addChildren([dashboard, account, broken])]),
    history: createMemoryHistory({ initialEntries: ["/dashboard"] }),
  });
  forgetsWhenStale(router, reads, seen);
  const shown = () => router.state.matches.find((match) => match.routeId === "/_team")?.context;
  return { router, asked, shown };
}

describe("a layout's kept read", () => {
  it("is read on entering, and not again on each click between the layout's pages", async () => {
    const { router, asked, shown } = team();
    await router.load();
    await router.navigate({ href: "/account" });
    await router.navigate({ href: "/dashboard" });
    expect(asked).toEqual(["enter"]);
    expect(shown()).toMatchObject({ who: "Stefan 1" });
  });

  it("is read again when a save reads the page again", async () => {
    const { router, asked, shown } = team();
    await router.load();
    await router.invalidate();
    expect(asked).toHaveLength(2);
    expect(shown()).toMatchObject({ who: "Stefan 2" });
    await router.navigate({ href: "/account" });
    expect(asked).toHaveLength(2);
  });

  it("is read again on the first click after the tab was out of sight", async () => {
    const { seen, show } = tab();
    const { router, asked } = team(seen);
    await router.load();
    show("hidden");
    await router.navigate({ href: "/account" });
    expect(asked).toHaveLength(1);
    show("visible");
    await router.navigate({ href: "/dashboard" });
    await router.navigate({ href: "/account" });
    expect(asked).toEqual(["enter", "stay"]);
  });

  it("is read again on the click after a page failed to load", async () => {
    const { router, asked } = team();
    await router.load();
    await router.navigate({ href: "/team" });
    expect(router.state.matches.at(-1)?.status).toBe("error");
    await router.navigate({ href: "/account" });
    expect(asked).toEqual(["enter", "stay"]);
  });

  it("is read again on coming back from outside the layout, as after signing in", async () => {
    const { router, asked, shown } = team();
    await router.load();
    await router.navigate({ href: "/sign-in" });
    await router.navigate({ href: "/account" });
    expect(asked).toEqual(["enter", "enter"]);
    expect(shown()).toMatchObject({ who: "Stefan 2" });
  });
});

describe("Kept", () => {
  it("keeps one answer for each key", async () => {
    const kept = new Kept<string>();
    const asked: string[] = [];
    const read = (key: string) => () => {
      asked.push(key);
      return Promise.resolve(key);
    };
    await kept.read("Harbor Lane Bakery", "enter", read("Harbor Lane Bakery"));
    await kept.read("Flying Cow Roofing", "enter", read("Flying Cow Roofing"));
    expect(await kept.read("Harbor Lane Bakery", "stay", read("again"))).toBe("Harbor Lane Bakery");
    expect(asked).toEqual(["Harbor Lane Bakery", "Flying Cow Roofing"]);
  });

  it("lets a preload use a kept answer but keeps none of its own", async () => {
    const kept = new Kept<string>();
    expect(await kept.read("a", "preload", () => Promise.resolve("preloaded"))).toBe("preloaded");
    expect(await kept.read("a", "stay", () => Promise.resolve("read"))).toBe("read");
    expect(await kept.read("a", "preload", () => Promise.resolve("again"))).toBe("read");
  });

  it("doesn't keep a read that failed", async () => {
    const kept = new Kept<string>();
    await expect(
      kept.read("a", "enter", () => Promise.reject(new Error("The server didn't answer."))),
    ).rejects.toThrow("The server didn't answer.");
    expect(await kept.read("a", "stay", () => Promise.resolve("read"))).toBe("read");
  });

  it("forgets every answer at once", async () => {
    const reads = new KeptReads();
    const who = reads.kept<string>();
    const other = reads.kept<string>();
    await who.read("", "enter", () => Promise.resolve("Stefan"));
    await other.read("a", "enter", () => Promise.resolve("Harbor Lane Bakery"));
    reads.forget();
    expect(await who.read("", "stay", () => Promise.resolve("read again"))).toBe("read again");
    expect(await other.read("a", "stay", () => Promise.resolve("found again"))).toBe("found again");
  });
});
