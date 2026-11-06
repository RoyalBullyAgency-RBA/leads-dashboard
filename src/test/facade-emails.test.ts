// #114: a Client's Facade emails in the Client config module (src/lib/contacts.ts), grouped by its
// Facade domains with catch-all on, checked against them before saving, and flagged where shown as
// a Facade phone is. Made-up addresses: real ones live only in the database.
import { describe, expect, it } from "vitest";
import {
  facadeEmailGroups,
  facadeEmailProblem,
  whereShown,
  type ContactRow,
  type DomainRow,
} from "@/lib/contacts";
import type { WhereShownRow } from "@/lib/where-shown";

const FLYING_COW = "client-flying-cow";
const NU_SUNN = "client-nu-sunn";
const CLIENTS = [
  { id: FLYING_COW, name: "Flying Cow Roofing" },
  { id: NU_SUNN, name: "Nu Sunn" },
];

function domain(clientId: string, name: string, role: DomainRow["role"]): DomainRow {
  return {
    id: `d-${name}`,
    client_id: clientId,
    name,
    role,
    owner: null,
    owner_company: null,
    dns_control: null,
    dns_company: null,
    mail_host: null,
    mail_company: null,
  };
}

const DOMAINS = [
  domain(FLYING_COW, "flyingcow.example", "both"),
  domain(FLYING_COW, "cowmail.example", "facade_domain"),
  domain(FLYING_COW, "flyingcowsite.example", "client_site"),
  domain(NU_SUNN, "nusunn.example", "both"),
];

function email(clientId: string, value: string, more: Partial<ContactRow> = {}): ContactRow {
  return {
    id: `c-${value}`,
    client_id: clientId,
    kind: "facade_email",
    value,
    forwards_to: [],
    status: "confirmed",
    origin: "server read",
    origin_date: "2026-10-29",
    ...more,
  };
}

describe("facadeEmailGroups", () => {
  it("groups a Client's Facade emails by its Facade domains, each with catch-all on, and with today's forward", () => {
    const groups = facadeEmailGroups(
      [
        email(FLYING_COW, "lsa@flyingcow.example"),
        email(FLYING_COW, "info@flyingcow.example", { forwards_to: ["owner@cow.example"] }),
        email(NU_SUNN, "info@nusunn.example"),
        email(FLYING_COW, "owner@gmail.example", { kind: "own_email", origin: "app" }),
      ],
      DOMAINS,
      FLYING_COW,
    );
    expect(
      groups.map((g) => [
        g.domain,
        g.catchAll,
        g.ofClient,
        g.addresses.map((a) => [a.value, a.forwardsTo]),
      ]),
    ).toEqual([
      // A Facade domain with no address yet is listed, so one can be added to it.
      ["cowmail.example", "on", true, []],
      [
        "flyingcow.example",
        "on",
        true,
        [
          ["info@flyingcow.example", ["owner@cow.example"]],
          ["lsa@flyingcow.example", []],
        ],
      ],
    ]);
  });

  it("keeps an address whose domain is no longer one of the Client's Facade domains, flagged as such", () => {
    const groups = facadeEmailGroups(
      [email(FLYING_COW, "old@flyingcowsite.example")],
      DOMAINS,
      FLYING_COW,
    );
    expect(groups.map((g) => [g.domain, g.catchAll, g.ofClient, g.addresses.length])).toEqual([
      ["cowmail.example", "on", true, 0],
      ["flyingcow.example", "on", true, 0],
      ["flyingcowsite.example", null, false, 1],
    ]);
  });

  it("says each address's forwarding and verified checks haven't run yet", () => {
    const [, cow] = facadeEmailGroups(
      [email(FLYING_COW, "info@flyingcow.example")],
      DOMAINS,
      FLYING_COW,
    );
    expect(cow!.addresses[0]!.checks).toEqual({
      forwarding: "not checked yet",
      verified: "not checked yet",
    });
  });
});

describe("facadeEmailProblem", () => {
  const mine = [email(FLYING_COW, "info@flyingcow.example")];
  const problem = (value: string, changing?: string) =>
    facadeEmailProblem(value, mine, DOMAINS, CLIENTS, FLYING_COW, changing);

  it("takes an address on one of the Client's Facade domains", () => {
    expect(problem("sales@flyingcow.example")).toBeNull();
    expect(problem("Jobs@CowMail.example")).toBeNull();
  });

  it("refuses an address on a domain that isn't one of the Client's Facade domains", () => {
    expect(problem("info@flyingcowsite.example")).toBe(
      "flyingcowsite.example isn't one of Flying Cow Roofing's Facade domains.",
    );
    expect(problem("info@nusunn.example")).toBe(
      "nusunn.example isn't one of Flying Cow Roofing's Facade domains.",
    );
    expect(problem("info@elsewhere.example")).toBe(
      "elsewhere.example isn't one of Flying Cow Roofing's Facade domains.",
    );
  });

  it("refuses an empty value, one that isn't an address, and one the Client already has", () => {
    expect(problem(" ")).toBe("Type an email address.");
    expect(problem("info.flyingcow.example")).toBe("That isn't an email address.");
    expect(problem("INFO@flyingcow.example")).toBe(
      "Facade email already has INFO@flyingcow.example.",
    );
    expect(problem("info@flyingcow.example", "c-info@flyingcow.example")).toBeNull();
  });
});

describe("whereShown of a Facade email", () => {
  const shown = (more: Partial<WhereShownRow>): WhereShownRow => ({
    id: `e-${JSON.stringify(more)}`,
    tracking_number_id: null,
    contact_id: "c-info",
    kind: "client_site",
    domain_id: null,
    note: null,
    ...more,
  });
  const view = (rows: WhereShownRow[]) =>
    whereShown({
      target: { contactId: "c-info" },
      value: "info@flyingcow.example",
      rows,
      domains: DOMAINS,
      clients: CLIENTS,
      clientId: FLYING_COW,
    });

  it("flags an address shown in two places, as a Facade phone is", () => {
    expect(
      view([
        shown({ domain_id: "d-flyingcow.example" }),
        shown({ kind: "google_business_profile" }),
      ]).flags,
    ).toEqual(["Shown in two places"]);
  });

  it("flags an address shown on another Client's site, as a Facade phone is", () => {
    expect(view([shown({ domain_id: "d-nusunn.example" })]).flags).toEqual([
      "On another Client's site: nusunn.example, Nu Sunn's",
    ]);
  });

  it("flags neither for one place on the Client's own site, and keeps a number's places apart", () => {
    const flyingCowSite = shown({ domain_id: "d-flyingcow.example" });
    const aNumbers = shown({ contact_id: null, tracking_number_id: "501", kind: "ad" });
    const one = view([flyingCowSite, aNumbers]);
    expect(one.flags).toEqual([]);
    expect(one.places.map((p) => p.place)).toEqual(["Client site flyingcow.example"]);
  });
});
