import { afterEach, describe, expect, it, vi } from "vitest";
import server from "@/server";

const startFetch = vi.hoisted(() => vi.fn<(request: Request, opts?: unknown) => Response>());

vi.mock("@tanstack/react-start/server-entry", () => ({ default: { fetch: startFetch } }));

const json = (body: string, status = 500) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });

const page = (request = new Request("https://leads.example/dashboard")) =>
  server.fetch(request, { context: {} });

afterEach(() => {
  startFetch.mockReset();
  vi.restoreAllMocks();
});

describe("the server entry", () => {
  it("hands Start the request and its options, and returns what Start answers", async () => {
    const answer = new Response("<html>dashboard</html>", { status: 200 });
    startFetch.mockReturnValue(answer);
    const request = new Request("https://leads.example/dashboard");

    expect(await server.fetch(request, { context: {} })).toBe(answer);
    expect(startFetch).toHaveBeenCalledWith(request, { context: {} });
  });

  it("shows the error page in place of the body h3 gives an error it swallowed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    startFetch.mockReturnValue(json(JSON.stringify({ unhandled: true, message: "HTTPError" })));

    const response = await page();

    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(await response.text()).toContain("This page didn't load");
  });

  it.each([
    ["another error's body", JSON.stringify({ unhandled: false, message: "HTTPError" })],
    ["another message", JSON.stringify({ unhandled: true, message: "Not found" })],
    ["null", "null"],
    ["a number", "5"],
    ["a body that isn't JSON", "not json"],
  ])("passes on a 500 whose JSON is %s", async (_, body) => {
    const answer = json(body);
    startFetch.mockReturnValue(answer);

    expect(await page()).toBe(answer);
  });

  it("passes on an answer below 500, or one that isn't JSON", async () => {
    const swallowed = JSON.stringify({ unhandled: true, message: "HTTPError" });
    const notFound = json(swallowed, 404);
    startFetch.mockReturnValueOnce(notFound);
    expect(await page()).toBe(notFound);

    const html = new Response(swallowed, { status: 500, headers: { "content-type": "text/html" } });
    startFetch.mockReturnValueOnce(html);
    expect(await page()).toBe(html);
  });

  it("shows the error page when Start throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    startFetch.mockImplementation(() => {
      throw new Error("Start broke");
    });

    const response = await page();

    expect(response.status).toBe(500);
    expect(await response.text()).toContain("This page didn't load");
  });
});
