import { describe, expect, it } from "vitest";
import { errorMessage } from "@/hooks/use-routing";

describe("errorMessage", () => {
  it("reads an Error's message", () => {
    expect(errorMessage(new Error("The Clients didn't load"))).toBe("The Clients didn't load");
  });

  it("reads the message of an object that has one, as Supabase's errors are", () => {
    expect(errorMessage({ message: "JWT expired", code: "PGRST301" })).toBe("JWT expired");
  });

  it.each([
    ["an object whose message isn't text", { message: 401 }, "[object Object]"],
    ["an object with no message", { code: "PGRST301" }, "[object Object]"],
    ["null", null, "null"],
    ["undefined", undefined, "undefined"],
    ["text", "Offline", "Offline"],
    ["a number", 503, "503"],
  ])("writes out %s as it is", (_, error, message) => {
    expect(errorMessage(error)).toBe(message);
  });
});
