import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { functionError, textIn } from "@/lib/callsling";

const answered = (body: string | null, status: number) =>
  new FunctionsHttpError(new Response(body, { status }));

describe("functionError", () => {
  it("gives the error the function answered with", async () => {
    const error = await functionError("staff-add", answered('{"error":"Not staff"}', 403));

    expect(error.message).toBe("Not staff");
  });

  it("says a function answering 404 with no error isn't deployed", async () => {
    const error = await functionError("staff-add", answered(null, 404));

    expect(error.message).toBe("The staff-add function isn't deployed on Lovable Cloud yet.");
  });

  it("gives the HTTP status when the answer has no error to show", async () => {
    expect((await functionError("staff-add", answered("{}", 500))).message).toBe(
      "The staff-add function failed (HTTP 500).",
    );
    expect((await functionError("staff-add", answered('{"error":42}', 502))).message).toBe(
      "The staff-add function failed (HTTP 502).",
    );
    expect((await functionError("staff-add", answered("not JSON", 500))).message).toBe(
      "The staff-add function failed (HTTP 500).",
    );
  });

  it("says why a function couldn't be reached or started", async () => {
    expect((await functionError("staff-add", new FunctionsFetchError(null))).message).toBe(
      "Couldn't reach the staff-add function on Lovable Cloud. Usually it isn't deployed yet; otherwise the connection dropped.",
    );
    expect((await functionError("staff-add", new FunctionsRelayError(null))).message).toBe(
      "Lovable Cloud couldn't start the staff-add function.",
    );
  });

  it("keeps any other error, and makes one of what isn't", async () => {
    const other = new Error("offline");

    expect(await functionError("staff-add", other)).toBe(other);
    expect((await functionError("staff-add", "offline")).message).toBe("offline");
  });
});

describe("textIn", () => {
  it("reads a function's text answer, and nothing from any other shape", () => {
    expect(textIn({ message: "all OK." }, "message")).toBe("all OK.");
    expect(textIn({ message: 42 }, "message")).toBe("");
    expect(textIn({}, "message")).toBe("");
    expect(textIn(null, "message")).toBe("");
    expect(textIn("all OK.", "message")).toBe("");
  });
});
