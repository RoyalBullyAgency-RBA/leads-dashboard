import { describe, expect, it } from "vitest";
import type { CallSlingCompany } from "@/lib/clients";
import { clientContacts, globalSettings, type ContactRow, type GlobalRow } from "@/lib/contacts";
import { routeMessages } from "@/lib/routing";
import { callPayload, delivery } from "./fixtures/deliveries";

// Made-up addresses and numbers: real ones live only in the database (#52, story 27).
const FLYING_COW = "client-flying-cow";
const NU_SUNN = "client-nu-sunn";
const ART = "client-art";

function row(
  clientId: string,
  kind: ContactRow["kind"],
  value: string,
  more: Partial<ContactRow> = {},
): ContactRow {
  return {
    client_id: clientId,
    kind,
    value,
    forwards_to: [],
    status: "confirmed",
    client_contacts_version: 43,
    client_contacts_date: "2026-10-18",
    ...more,
  };
}

// A Client with no CallSling, for the tests about the copy.
const NO_CALLSLING = { companies: [], seenNumbers: [] };

function globalRow(more: Partial<GlobalRow> = {}): GlobalRow {
  return {
    forward_to: [],
    client_contacts_version: 43,
    client_contacts_date: "2026-10-18",
    ...more,
  };
}

describe("clientContacts", () => {
  it("gives a Client's Facade emails with their forwards, its Own email and Own phone", () => {
    const view = clientContacts({
      ...NO_CALLSLING,
      clientId: FLYING_COW,
      global: null,
      rows: [
        row(FLYING_COW, "own_phone", "214-555-0100"),
        row(FLYING_COW, "facade_email", "info@cow.example", {
          forwards_to: ["owner@cow.example", "copies@agency.example"],
        }),
        row(FLYING_COW, "own_email", "owner@cow.example"),
        row(NU_SUNN, "own_email", "someone@sun.example"),
      ],
    });

    expect(view.fields).toEqual([
      {
        kind: "facade_email",
        label: "Facade email",
        ownership: "ours",
        origin: "Client Contacts",
        empty: "None yet",
        contacts: [
          {
            value: "info@cow.example",
            forwardsTo: ["owner@cow.example", "copies@agency.example"],
            unconfirmed: false,
          },
        ],
      },
      {
        kind: "own_email",
        label: "Own email",
        ownership: "theirs",
        origin: "Client Contacts",
        empty: "None yet",
        contacts: [{ value: "owner@cow.example", forwardsTo: [], unconfirmed: false }],
      },
      {
        kind: "facade_phone",
        label: "Facade phone",
        ownership: "ours",
        origin: "CallSling",
        empty: "No CallSling",
        contacts: [],
      },
      {
        kind: "own_phone",
        label: "Own phone",
        ownership: "theirs",
        origin: "Client Contacts",
        empty: "None yet",
        contacts: [{ value: "214-555-0100", forwardsTo: [], unconfirmed: false }],
      },
    ]);
  });

  it('gives a Client with nothing copied every field with no contacts, for "none yet"', () => {
    const view = clientContacts({
      ...NO_CALLSLING,
      clientId: FLYING_COW,
      global: null,
      rows: [row(NU_SUNN, "facade_email", "info@sun.example")],
    });

    expect(view.fields.map((f) => [f.label, f.contacts])).toEqual([
      ["Facade email", []],
      ["Own email", []],
      ["Facade phone", []],
      ["Own phone", []],
    ]);
    // The copy still has a date, so the page can say what it was copied from.
    expect(view.asOf).toEqual({ version: 43, date: "2026-10-18", label: "18 Oct" });
  });

  it("is as of the copy's newest version, and leaves out contacts an older version had", () => {
    const view = clientContacts({
      ...NO_CALLSLING,
      clientId: FLYING_COW,
      global: null,
      rows: [
        row(FLYING_COW, "own_email", "old@cow.example", {
          client_contacts_version: 42,
          client_contacts_date: "2026-10-16",
        }),
        row(FLYING_COW, "own_email", "owner@cow.example", {
          client_contacts_version: 44,
          client_contacts_date: "2026-10-21",
        }),
        row(NU_SUNN, "own_email", "someone@sun.example"),
      ],
    });

    expect(view.asOf).toEqual({ version: 44, date: "2026-10-21", label: "21 Oct" });
    expect(view.fields[1]?.contacts.map((c) => c.value)).toEqual(["owner@cow.example"]);
  });

  it("keeps a value Client Contacts marks unconfirmed unconfirmed, and lists several by value", () => {
    const view = clientContacts({
      ...NO_CALLSLING,
      clientId: FLYING_COW,
      global: null,
      rows: [
        row(FLYING_COW, "facade_email", "sales@cow.example", { status: "unconfirmed" }),
        row(FLYING_COW, "facade_email", "info@cow.example"),
      ],
    });

    expect(view.fields[0]?.contacts).toEqual([
      { value: "info@cow.example", forwardsTo: [], unconfirmed: false },
      { value: "sales@cow.example", forwardsTo: [], unconfirmed: true },
    ]);
  });

  it("has no as-of date when nothing has been copied for any Client", () => {
    expect(
      clientContacts({ ...NO_CALLSLING, clientId: FLYING_COW, rows: [], global: null }).asOf,
    ).toBeNull();
  });

  it("gives every Client the Global forward and the spam check, as of the Global copy", () => {
    const global = globalRow({
      forward_to: ["copies@agency.example"],
      client_contacts_version: 44,
      client_contacts_date: "2026-10-21",
    });
    const rows = [row(FLYING_COW, "own_email", "owner@cow.example")];

    for (const clientId of [FLYING_COW, NU_SUNN, "client-with-nothing-copied"])
      expect(clientContacts({ ...NO_CALLSLING, clientId, rows, global }).fromGlobal).toEqual({
        asOf: { version: 44, date: "2026-10-21", label: "21 Oct" },
        forwardTo: ["copies@agency.example"],
        spamCheck: "not yet",
      });
  });

  it("gives a Client no Global forward before Global is copied, and still no spam check", () => {
    expect(
      clientContacts({ ...NO_CALLSLING, clientId: FLYING_COW, rows: [], global: null }).fromGlobal,
    ).toEqual({
      asOf: null,
      forwardTo: [],
      spamCheck: "not yet",
    });
  });
});

// Facade phones (#55) are the tracking numbers routing has seen in deliveries, under the CallSling
// companies linked to the Client. Made-up companies, numbers and ids.
function company(companyId: string, clientId: string | null): CallSlingCompany {
  return {
    company_id: companyId,
    company_name: `Company ${companyId}`,
    campaign_id: null,
    campaign_name: null,
    client_id: clientId,
  };
}

function call(id: number, companyId: number, trackingNumberId: number, phone: string) {
  return delivery(
    `d${id}`,
    callPayload({
      call_id: id,
      company: { company_name: `Company ${companyId}`, company_id: companyId },
      tracking_number_id: trackingNumberId,
      tracking_phone_number: phone,
    }),
  );
}

// The contact view as the config page builds it: the routing's seen numbers and the links.
function withCalls(clientId: string, companies: CallSlingCompany[], deliveries = CALLS) {
  const { numbers } = routeMessages({ deliveries, companies });
  return clientContacts({ clientId, rows: [], global: null, companies, seenNumbers: numbers });
}

const CALLS = [
  call(1, 100, 501, "+15550100001"),
  call(2, 100, 501, "+15550100001"),
  call(3, 100, 502, "+15550100002"),
  call(4, 200, 601, "+15550200001"),
  call(5, 300, 701, "+15550300001"),
  call(6, 999, 901, "+15550999001"),
];

const facadePhone = (view: ReturnType<typeof clientContacts>) =>
  view.fields.find((f) => f.kind === "facade_phone");

describe("clientContacts' Facade phones", () => {
  it("are the numbers seen for the Client's own companies only, ours, from CallSling", () => {
    const companies = [company("100", FLYING_COW), company("200", NU_SUNN)];

    expect(facadePhone(withCalls(FLYING_COW, companies))).toEqual({
      kind: "facade_phone",
      label: "Facade phone",
      ownership: "ours",
      origin: "CallSling",
      empty: "None yet",
      contacts: [
        { value: "+15550100001", forwardsTo: [], unconfirmed: false },
        { value: "+15550100002", forwardsTo: [], unconfirmed: false },
      ],
    });
  });

  it("list both companies' numbers for a Client with two, as Art Electric & HVAC has", () => {
    const companies = [company("100", ART), company("300", ART), company("200", NU_SUNN)];

    expect(facadePhone(withCalls(ART, companies))?.contacts.map((c) => c.value)).toEqual([
      "+15550100001",
      "+15550100002",
      "+15550300001",
    ]);
  });

  it('say "No CallSling" for a Client with no CallSling company', () => {
    const companies = [company("100", FLYING_COW), company("999", null)];

    expect(facadePhone(withCalls(NU_SUNN, companies))).toMatchObject({
      empty: "No CallSling",
      contacts: [],
    });
  });

  it('say "None yet" for a Client whose company no call has reached the app for', () => {
    const companies = [company("100", FLYING_COW), company("400", NU_SUNN)];

    expect(facadePhone(withCalls(NU_SUNN, companies))).toMatchObject({
      empty: "None yet",
      contacts: [],
    });
  });
});

describe("globalSettings", () => {
  it("is what the Global page shows, the same as each Client gets", () => {
    const global = globalRow({ forward_to: ["copies@agency.example", "backup@agency.example"] });

    expect(globalSettings(global)).toEqual({
      asOf: { version: 43, date: "2026-10-18", label: "18 Oct" },
      forwardTo: ["copies@agency.example", "backup@agency.example"],
      spamCheck: "not yet",
    });
    expect(
      clientContacts({ ...NO_CALLSLING, clientId: FLYING_COW, rows: [], global }).fromGlobal,
    ).toEqual(globalSettings(global));
  });
});
