import { afterEach, describe, expect, it, vi } from "vitest";
import { describeError } from "@/lib/error-capture";
import { reportLovableError } from "@/lib/lovable-error-reporting";

const hooks = ["__lovableEvents", "__lovableReportRuntimeError"];

afterEach(() => {
  for (const hook of hooks) Reflect.deleteProperty(window, hook);
});

describe("reportLovableError", () => {
  it("hands the error to lovable.js's capture and runtime-error hooks", () => {
    const captureException = vi.fn();
    const reportRuntimeError = vi.fn();
    Object.assign(window, {
      __lovableEvents: { captureException },
      __lovableReportRuntimeError: reportRuntimeError,
    });
    const error = new Error("The Leads didn't load");

    reportLovableError(error, { screen: "leads" });

    expect(captureException).toHaveBeenCalledWith(
      error,
      { source: "react_error_boundary", route: window.location.pathname, screen: "leads" },
      { mechanism: "react_error_boundary", handled: false, severity: "error" },
    );
    expect(reportRuntimeError).toHaveBeenCalledWith({
      message: "The Leads didn't load",
      stack: error.stack,
      filename: window.location.pathname,
    });
  });

  it("does nothing outside the editor, where lovable.js sets no hooks", () => {
    expect(() => {
      reportLovableError(new Error("Outside the editor"));
    }).not.toThrow();
  });

  it.each([
    [new Response(null, { status: 404 }), "Response 404"],
    ["A plain string", "A plain string"],
    [{ message: "permission denied", code: "42501" }, "permission denied"],
    [{ code: "42501" }, '{"code":"42501"}'],
    [null, "null"],
    [undefined, "undefined"],
  ])("describes a thrown %s as %s", (thrown, message) => {
    const reportRuntimeError = vi.fn();
    Object.assign(window, { __lovableReportRuntimeError: reportRuntimeError });

    reportLovableError(thrown);

    expect(reportRuntimeError).toHaveBeenCalledWith({
      message,
      filename: window.location.pathname,
    });
  });
});

describe("describeError", () => {
  it("keeps each cause and the status h3 gives an error", () => {
    const cause = new Error("connection refused");
    const error = Object.assign(new Error("The Leads didn't load", { cause }), { status: 502 });

    const described = describeError(error);

    expect(described).toContain("The Leads didn't load");
    expect(described).toContain(" (status 502)");
    expect(described).toContain("caused by: Error: connection refused");
  });

  it("reads the status from statusCode where the error has no status", () => {
    const error = Object.assign(new Error("Not found"), { statusCode: 404 });

    expect(describeError(error)).toContain(" (status 404)");
  });

  it("writes out what isn't an Error, as JSON where it can", () => {
    expect(describeError({ code: "42501" })).toBe('{"code":"42501"}');
    expect(describeError("A plain string")).toBe("A plain string");
    expect(describeError(Symbol("hook"))).toBe("Symbol(hook)");
    expect(describeError(null)).toBe("");
  });
});
