// A Client's platform links on its config page (#191, spec #186 stories 26–29, 42). The IDs are
// made up.
import { describe, expect, it } from "vitest";
import {
  checkLinkId,
  ghlBuildApplies,
  platformLinks,
  tidyReason,
  type PlatformLinkRow,
} from "@/lib/platform-links";

const FLYING_COW = "client-flying-cow";
const NU_SUNN = "client-nu-sunn";
const SID = `AC${"0123456789abcdef".repeat(2)}`;

function row(more: Partial<PlatformLinkRow>): PlatformLinkRow {
  return {
    client_id: FLYING_COW,
    platform: "twilio",
    external_id: null,
    none_reason: null,
    ...more,
  };
}

describe("platformLinks", () => {
  it("reads None yet for each platform a Client has no link for", () => {
    expect(platformLinks([], FLYING_COW).map((l) => [l.label, l.state, l.shown])).toEqual([
      ["Twilio subaccount", "none yet", "None yet"],
      ["GHL location", "none yet", "None yet"],
      ["Vapi assistant", "none yet", "None yet"],
    ]);
  });

  it("shows a linked ID, a None with its reason, and only this Client's links", () => {
    const rows = [
      row({ platform: "twilio", external_id: SID }),
      row({ platform: "ghl", none_reason: "not in GHL" }),
      row({
        client_id: NU_SUNN,
        platform: "vapi",
        external_id: "11111111-1111-4111-8111-111111111111",
      }),
    ];
    expect(platformLinks(rows, FLYING_COW).map((l) => [l.state, l.shown])).toEqual([
      ["linked", SID],
      ["none", "None: not in GHL"],
      ["none yet", "None yet"],
    ]);
  });
});

// The checklist module (spec #186, story 42) reads this to hide the GHL Build.
describe("ghlBuildApplies", () => {
  it("is false only when the GHL location is marked None", () => {
    const ghl = (more: Partial<PlatformLinkRow>) => [row({ platform: "ghl", ...more })];
    expect(ghlBuildApplies(platformLinks(ghl({ none_reason: "not in GHL" }), FLYING_COW))).toBe(
      false,
    );
    expect(ghlBuildApplies(platformLinks(ghl({ external_id: "LocFlyingCow1" }), FLYING_COW))).toBe(
      true,
    );
    // None yet is a gap nobody has checked, so the Build still shows.
    expect(ghlBuildApplies(platformLinks([], FLYING_COW))).toBe(true);
  });

  it("goes by this Client's GHL location, not another's", () => {
    const rows = [row({ client_id: NU_SUNN, platform: "ghl", none_reason: "not in GHL" })];
    expect(ghlBuildApplies(platformLinks(rows, FLYING_COW))).toBe(true);
  });
});

describe("checkLinkId", () => {
  const clients = [
    { id: FLYING_COW, name: "Flying Cow Roofing" },
    { id: NU_SUNN, name: "Nu Sunn" },
  ];
  const check = (
    platform: PlatformLinkRow["platform"],
    typed: string,
    rows: PlatformLinkRow[] = [],
  ) => checkLinkId({ platform, typed, clientId: FLYING_COW, rows, clients });

  it("takes each platform's ID as pasted, trimmed, with its letters as the platform writes them", () => {
    expect(check("twilio", `  ${SID.toUpperCase()} `)).toEqual({ id: SID });
    expect(check("vapi", " 1A2B3C4D-1111-4111-8111-111111111111")).toEqual({
      id: "1a2b3c4d-1111-4111-8111-111111111111",
    });
    expect(check("ghl", " LocFlyingCow1 ")).toEqual({ id: "LocFlyingCow1" });
  });

  it("refuses an ID not shaped like its platform's, saying what one looks like", () => {
    // An Auth token is 32 hex digits with no AC: never stored as a SID.
    expect(check("twilio", "0123456789abcdef0123456789abcdef")).toEqual({
      problem: "A Twilio subaccount SID is AC followed by 32 letters and digits (0–9, a–f).",
    });
    expect(check("vapi", "assistant-1")).toEqual({
      problem: "A Vapi assistant ID looks like 1a2b3c4d-1111-4111-8111-111111111111.",
    });
    expect(check("ghl", "Loc Flying Cow")).toEqual({
      problem: "A GHL location ID is letters and digits only.",
    });
    expect(check("ghl", "   ")).toEqual({ problem: "Type the GHL location ID." });
  });

  it("refuses an ID another Client already has, naming that Client", () => {
    const rows = [row({ client_id: NU_SUNN, platform: "twilio", external_id: SID })];
    expect(check("twilio", SID, rows)).toEqual({
      problem: `Twilio subaccount ${SID} is already linked to Nu Sunn.`,
    });
    // This Client's own link, saved again, is no clash.
    expect(check("twilio", SID, [row({ external_id: SID })])).toEqual({ id: SID });
    // Nor is the same ID on another platform.
    expect(
      check("ghl", "Abc123", [
        row({ client_id: NU_SUNN, platform: "vapi", external_id: "Abc123" }),
      ]),
    ).toEqual({ id: "Abc123" });
  });
});

describe("tidyReason", () => {
  it("trims a reason and reads a blank one as none, so None always says why", () => {
    expect(tidyReason("  not   in GHL ")).toBe("not in GHL");
    expect(tidyReason("   ")).toBeNull();
  });
});
