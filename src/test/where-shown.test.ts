// #112: where a Facade phone is shown, in the Client config module (src/lib/contacts.ts): each
// place, the number's Source, and the two flags, which warn and are never stored. Made-up names.
import { describe, expect, it } from "vitest";
import { configHistory, whereShown, type DomainRow } from "@/lib/contacts";
import type { WhereShownRow } from "@/lib/where-shown";

const FLYING_COW = "client-flying-cow";
const NU_SUNN = "client-nu-sunn";
const CLIENTS = [
  { id: FLYING_COW, name: "Flying Cow Roofing" },
  { id: NU_SUNN, name: "Nu Sunn" },
];

function domain(id: string, clientId: string, name: string): DomainRow {
  return {
    id,
    client_id: clientId,
    name,
    role: "client_site",
    owner: null,
    owner_company: null,
    dns_control: null,
    dns_company: null,
    mail_host: null,
    mail_company: null,
  };
}
const DOMAINS = [
  domain("d-cow", FLYING_COW, "flyingcow.example"),
  domain("d-sunn", NU_SUNN, "nusunn.example"),
];

let next = 0;
function shown(
  kind: WhereShownRow["kind"],
  more: Partial<WhereShownRow> = {},
  trackingNumberId = "501",
): WhereShownRow {
  return {
    id: `e${++next}`,
    tracking_number_id: trackingNumberId,
    contact_id: null,
    kind,
    domain_id: null,
    note: null,
    ...more,
  };
}

const view = (rows: WhereShownRow[]) =>
  whereShown({
    target: { trackingNumberId: "501" },
    value: "+15550100001",
    rows,
    domains: DOMAINS,
    clients: CLIENTS,
    clientId: FLYING_COW,
  });

describe("whereShown", () => {
  it("gives a number shown in one place that place as its Source", () => {
    const one = view([shown("client_site", { domain_id: "d-cow" }), shown("ad", {}, "502")]);
    expect(one.places.map((p) => p.place)).toEqual(["Client site flyingcow.example"]);
    expect(one.source).toBe("Client site");
  });

  it("gives a number shown in several places one Source naming them all", () => {
    const several = view([
      shown("google_business_profile"),
      shown("client_site", { domain_id: "d-cow", note: "header" }),
    ]);
    expect(several.places.map((p) => p.place)).toEqual([
      "Client site flyingcow.example: header",
      "Google Business Profile",
    ]);
    expect(several.source).toBe("Client site or Google Business Profile");
  });

  it("gives a number shown nowhere the number itself as its Source", () => {
    expect(view([shown("ad", {}, "502")])).toEqual({
      places: [],
      source: "+15550100001",
      flags: [],
    });
  });

  it("flags a number shown in two places", () => {
    expect(
      view([shown("google_business_profile"), shown("ad", { note: "Spring mailer" })]).flags,
    ).toEqual(["Shown in two places"]);
  });

  it("flags a number shown on another Client's site, naming that Client", () => {
    expect(view([shown("client_site", { domain_id: "d-sunn" })]).flags).toEqual([
      "On another Client's site: nusunn.example, Nu Sunn's",
    ]);
  });

  it("flags neither for one entry on the Client's own site", () => {
    expect(view([shown("client_site", { domain_id: "d-cow" })]).flags).toEqual([]);
  });

  it("names somewhere else by its note, and a Client site whose domain isn't set as a Client site", () => {
    const places = view([shown("other", { note: "Van wrap" }), shown("client_site")]).places;
    expect(places.map((p) => p.place)).toEqual(["Client site", "Van wrap"]);
  });
});

describe("configHistory of where a number is shown", () => {
  it("says a place was added, changed and removed, as the database logs it", () => {
    const entry = (
      id: number,
      change: "added" | "changed" | "removed",
      before: string | null,
      after: string | null,
    ) => ({
      id,
      client_id: FLYING_COW,
      table_name: "where_shown",
      row_id: "e1",
      field: "where_shown",
      change,
      before,
      after,
      changed_by: "stefan@example.com",
      changed_at: "2026-11-05T18:00:00Z",
    });
    const history = configHistory(
      [
        entry(1, "added", null, "+15550100001 (Client site nusunn.example)"),
        entry(2, "changed", "+15550100001 (Ad)", "+15550100001 (Social media)"),
        entry(3, "removed", "+15550100001 (Van wrap)", null),
      ],
      FLYING_COW,
    );
    expect(history.map((h) => h.what).reverse()).toEqual([
      "Where shown added: +15550100001 (Client site nusunn.example)",
      "Where shown changed from +15550100001 (Ad) to +15550100001 (Social media)",
      "Where shown removed: +15550100001 (Van wrap)",
    ]);
  });
});
