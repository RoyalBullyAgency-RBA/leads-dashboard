import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { keptReads } from "@/router";
import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  const router = () =>
    createRouter({
      routeTree,
      context: { queryClient: new QueryClient(), kept: keptReads().kept },
    });

  it("has / of its own, which sends the person on to the Dashboard or to sign in", () => {
    expect(router().matchRoutes("/").at(-1)?.routeId).toBe("/");
  });

  it("puts the Dashboard and Settings inside the team's frame", () => {
    expect(
      router()
        .matchRoutes("/dashboard")
        .map((match) => match.routeId),
    ).toContain("/_team");
    expect(router().matchRoutes("/settings/account").at(-1)?.routeId).toBe(
      "/_team/settings/account",
    );
  });
});
