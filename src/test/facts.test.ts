// A Client's Facts as its config page shows them (#187, spec #186 stories 1–6, 8–11, 13–16, 25),
// from the rows the database keeps. The values are made up, never a real EIN or address.
import { describe, expect, it } from "vitest";
import { configHistory, type ConfigChangeRow } from "@/lib/contacts";
import {
  clientFacts,
  confirmationProblem,
  factNoneProblem,
  factValueInput,
  type FactRow,
} from "@/lib/facts";

const COW = "00000000-0000-0000-0000-00000000c0c0";
const OTHER = "00000000-0000-0000-0000-00000000babe";

function row(over: Partial<FactRow>): FactRow {
  return {
    id: "f1",
    client_id: COW,
    key: "legal_business_name",
    value: "Example Roofing and Gutters LLC",
    none_reason: null,
    status: "suggested",
    source: "Texas Comptroller",
    proof_url: "https://comptroller.example/entity/1",
    confirmed_by: null,
    confirmed_at: null,
    entered_by: "stefan@example.com",
    entered_at: "2026-11-11T15:00:00Z",
    ...over,
  };
}

const states = (rows: FactRow[]) => clientFacts(rows, COW).map((f) => [f.label, f.state]);

describe("a Client's Facts", () => {
  it("are the first A2P Facts, each None yet when nobody has looked", () => {
    expect(states([])).toEqual([
      ["Legal business name", "none yet"],
      ["Public business name", "none yet"],
      ["Business type", "none yet"],
      ["EIN", "none yet"],
      ["Street address", "none yet"],
    ]);
  });

  it("show a value as Suggested with its source, proof link, and who entered it when", () => {
    const [legal] = clientFacts([row({})], COW);
    expect(legal).toMatchObject({
      state: "suggested",
      value: "Example Roofing and Gutters LLC",
      source: "Texas Comptroller",
      proofUrl: "https://comptroller.example/entity/1",
      enteredBy: "stefan@example.com",
      enteredAt: "2026-11-11T15:00:00Z",
    });
  });

  it("show a Confirmed value with who confirmed it", () => {
    const [legal] = clientFacts(
      [row({ status: "confirmed", confirmed_by: "Michael", confirmed_at: "2026-11-12T09:00:00Z" })],
      COW,
    );
    expect(legal).toMatchObject({
      state: "confirmed",
      confirmedBy: "Michael",
      confirmedAt: "2026-11-12T09:00:00Z",
    });
  });

  it("show None with its reason, apart from None yet", () => {
    const rows = [
      row({
        key: "ein",
        value: null,
        status: null,
        source: null,
        proof_url: null,
        none_reason: "Sole proprietor, no EIN",
      }),
    ];
    expect(states(rows)[3]).toEqual(["EIN", "none"]);
    expect(clientFacts(rows, COW)[3]).toMatchObject({ reason: "Sole proprietor, no EIN" });
  });

  it("are only this Client's, and a key the app doesn't know isn't shown", () => {
    expect(
      states([row({ client_id: OTHER }), row({ id: "f2", key: "a2p_website", value: "x" })]),
    ).toEqual(states([]));
  });
});

describe("a Fact's value as typed", () => {
  const typed = (key: string, value: string, source = "", proofUrl = "") =>
    factValueInput(key as never, { value, source, proofUrl });

  it("is tidied, with its source and proof link; blank source and proof are none", () => {
    expect(typed("public_business_name", "  Example   Roofing ", " Client site ", "")).toEqual({
      write: { value: "Example Roofing", source: "Client site", proof_url: null },
    });
  });

  it("can't be blank: blank is None yet or None", () => {
    expect(typed("legal_business_name", "   ")).toEqual({
      problem: "Type the Legal business name, or mark it None.",
    });
  });

  it("an EIN is nine digits, kept as on the EIN letter", () => {
    expect(typed("ein", "123456789").write?.value).toBe("12-3456789");
    expect(typed("ein", "12-3456789").write?.value).toBe("12-3456789");
    expect(typed("ein", "12-34567")).toEqual({
      problem: "An EIN is 9 digits, such as 12-3456789.",
    });
  });

  it("a business type is one of Twilio's, or a Sole proprietor with no EIN", () => {
    expect(typed("business_type", "Limited Liability Corporation").write?.value).toBe(
      "Limited Liability Corporation",
    );
    expect(typed("business_type", "Sole proprietor (no EIN)").write?.value).toBe(
      "Sole proprietor (no EIN)",
    );
    expect(typed("business_type", "LLC")).toEqual({ problem: "Pick the business type." });
  });

  it("a proof link is a web address that opens", () => {
    expect(typed("ein", "12-3456789", "", "https://irs.example/letter").write?.proof_url).toBe(
      "https://irs.example/letter",
    );
    expect(typed("ein", "12-3456789", "", "irs letter")).toEqual({
      problem: "A proof link is a web address starting with https://.",
    });
  });

  it("None needs a reason, and confirming needs who confirmed it", () => {
    expect(factNoneProblem("  ")).toBe(
      'Say why it\'s None, such as "site run by another vendor".',
    );
    expect(factNoneProblem("site run by another vendor")).toBeNull();
    expect(confirmationProblem("")).toBe("Say who confirmed it, such as Michael or the Client.");
    expect(confirmationProblem("Michael")).toBeNull();
  });
});

describe("a Fact's changes in the Client's History", () => {
  let id = 0;
  const change = (over: Partial<ConfigChangeRow>): ConfigChangeRow => ({
    id: ++id,
    client_id: COW,
    table_name: "client_facts",
    row_id: "f1",
    field: "legal_business_name",
    change: "changed",
    before: null,
    after: null,
    changed_by: "stefan@example.com",
    changed_at: `2026-11-11T15:00:0${id}Z`,
    ...over,
  });

  it("read as what happened to which Fact, the status change included", () => {
    const rows = [
      change({ change: "added", after: "Example Roofing LLC" }),
      change({ field: "legal_business_name/status", after: "Suggested" }),
      change({ field: "legal_business_name/source", after: "Texas Comptroller" }),
      change({ field: "legal_business_name/proof_url", after: "https://x.example/1" }),
      change({
        field: "legal_business_name/status",
        before: "Suggested",
        after: "Confirmed by Michael",
      }),
      change({ before: "Example Roofing LLC", after: "Example Roofing and Gutters LLC" }),
      change({
        field: "legal_business_name/status",
        before: "Confirmed by Michael",
        after: "Suggested",
      }),
      change({ field: "ein", change: "added", after: "None: Sole proprietor" }),
      change({ field: "ein", change: "removed", before: "None: Sole proprietor" }),
    ];
    expect(configHistory(rows, COW).map((e) => e.what)).toEqual([
      "EIN removed: None: Sole proprietor",
      "EIN added: None: Sole proprietor",
      "Legal business name status changed from Confirmed by Michael to Suggested",
      "Legal business name changed from Example Roofing LLC to Example Roofing and Gutters LLC",
      "Legal business name status changed from Suggested to Confirmed by Michael",
      "Legal business name proof link set to https://x.example/1",
      "Legal business name source set to Texas Comptroller",
      "Legal business name status set to Suggested",
      "Legal business name added: Example Roofing LLC",
    ]);
  });
});
