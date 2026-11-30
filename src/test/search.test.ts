import { describe, expect, it } from "vitest";
import { searchText, withoutDefaults } from "@/lib/search";

describe("withoutDefaults", () => {
  it("leaves out each search value that is undefined, so the URL doesn't show it", () => {
    const search = withoutDefaults<{ client: string; tab: string; page: number }>({
      client: "client-flying-cow",
      tab: undefined,
      page: 0,
    });

    expect(search).toEqual({ client: "client-flying-cow", page: 0 });
    expect(Object.keys(search)).toEqual(["client", "page"]);
  });
});

describe("searchText", () => {
  it("reads text, and a number the router parsed, but not empty text", () => {
    expect(searchText("north")).toBe("north");
    expect(searchText(2026)).toBe("2026");
    expect(searchText("")).toBeUndefined();
    expect(searchText(null)).toBeUndefined();
  });
});
