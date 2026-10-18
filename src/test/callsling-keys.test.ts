// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  keyFingerprint,
  keyHint,
  readSecret,
  redactKey,
} from "../../supabase/functions/_shared/callsling-keys";

describe("CallSling key hints", () => {
  it("shows the first and last four characters of a long key", () => {
    expect(keyHint("CS-ABCDEFGHIJKLMNOP12")).toBe("CS-A••••••••OP12");
  });

  it("shows nothing of a short key", () => {
    expect(keyHint("short-key")).toBe("••••••••");
  });

  it("gives nothing for a key that isn't set", () => {
    expect(keyHint(null)).toBeNull();
  });
});

describe("reading a secret", () => {
  const env: Record<string, string> = { SET: "  value  ", BLANK: "   " };
  const read = (name: string) => env[name];

  it("trims it", () => {
    expect(readSecret(read, "SET")).toBe("value");
  });

  it("treats a blank or missing secret as not set", () => {
    expect(readSecret(read, "BLANK")).toBeNull();
    expect(readSecret(read, "MISSING")).toBeNull();
  });
});

describe("telling keys apart", () => {
  it("gives keys with the same hint different fingerprints", async () => {
    expect(keyHint("ABCDaaaaWXYZ")).toBe(keyHint("ABCDbbbbWXYZ"));
    expect(await keyFingerprint("ABCDaaaaWXYZ")).not.toBe(await keyFingerprint("ABCDbbbbWXYZ"));
  });

  it("gives the same key the same 16-digit fingerprint", async () => {
    const fingerprint = await keyFingerprint("CS-ABCDEFGHIJKLMNOP12");
    expect(fingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(await keyFingerprint("CS-ABCDEFGHIJKLMNOP12")).toBe(fingerprint);
    expect(await keyFingerprint(null)).toBeNull();
  });
});

describe("redacting a key from CallSling's message", () => {
  it("replaces every copy of the key with its hint", () => {
    const key = "CS-ABCDEFGHIJKLMNOP12";
    expect(redactKey(`Bad key ${key}, try again (${key})`, key)).toBe(
      "Bad key CS-A••••••••OP12, try again (CS-A••••••••OP12)",
    );
  });
});
