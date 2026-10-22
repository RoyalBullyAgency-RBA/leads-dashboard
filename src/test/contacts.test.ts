import { describe, expect, it } from "vitest";
import type { CallSlingCompany } from "@/lib/clients";
import {
  clientContacts,
  globalSettings,
  type ContactRow,
  type FacadePhoneSources,
  type GlobalRow,
} from "@/lib/contacts";
import type { SeenNumber } from "@/lib/routing";

// Made-up addresses and numbers: real ones live only in the database (#52, story 27).
const FLYING_COW = "client-flying-cow";
const NU_SUNN = "client-nu-sunn";
const ART = "client-art";

// No CallSling company is linked to anyone, and no number has been seen.
const NO_CALLSLING: FacadePhoneSources = { companies: [], numbers: [] };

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
      clientId: FLYING_COW,
      global: null,
      callsling: NO_CALLSLING,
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
        empty: "none yet",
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
        empty: "none yet",
        contacts: [{ value: "owner@cow.example", forwardsTo: [], unconfirmed: false }],
      },
      {
        kind: "facade_phone",
        label: "Facade phone",
        ownership: "ours",
        origin: "CallSling",
        empty: "no callsling",
        contacts: [],
      },
      {
        kind: "own_phone",
        label: "Own phone",
        ownership: "theirs",
        origin: "Client Contacts",
        empty: "none yet",
        contacts: [{ value: "214-555-0100", forwardsTo: [], unconfirmed: false }],
      },
    ]);
  });

  it('gives a Client with nothing copied every field with no contacts, for "none yet"', () => {
    const view = clientContacts({
      clientId: FLYING_COW,
      global: null,
      callsling: NO_CALLSLING,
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
      clientId: FLYING_COW,
      global: null,
      callsling: NO_CALLSLING,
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
      clientId: FLYING_COW,
      global: null,
      callsling: NO_CALLSLING,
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
      clientContacts({ clientId: FLYING_COW, rows: [], global: null, callsling: NO_CALLSLING })
        .asOf,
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
      expect(
        clientContacts({ clientId, rows, global, callsling: NO_CALLSLING }).fromGlobal,
      ).toEqual({
        asOf: { version: 44, date: "2026-10-21", label: "21 Oct" },
        forwardTo: ["copies@agency.example"],
        spamCheck: "not yet",
      });
  });

  it("gives a Client no Global forward before Global is copied, and still no spam check", () => {
    expect(
      clientContacts({ clientId: FLYING_COW, rows: [], global: null, callsling: NO_CALLSLING })
        .fromGlobal,
    ).toEqual({
      asOf: null,
      forwardTo: [],
      spamCheck: "not yet",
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
      clientContacts({ clientId: FLYING_COW, rows: [], global, callsling: NO_CALLSLING })
        .fromGlobal,
    ).toEqual(globalSettings(global));
  });
});

function company(companyId: string, clientId: string | null, name = `Company ${companyId}`) {
  return {
    company_id: companyId,
    company_name: name,
    campaign_id: null,
    campaign_name: null,
    client_id: clientId,
  } satisfies CallSlingCompany;
}

// A number as routing lists it: seen in a delivery, under its company.
function seen(phoneNumber: string, companyId: string, companyName = `Company ${companyId}`) {
  return {
    trackingNumberId: `tn-${phoneNumber}`,
    phoneNumber,
    source: null,
    companyId,
    companyName,
    campaignId: null,
    campaignName: null,
    callCount: 1,
  } satisfies SeenNumber;
}

const facadePhones = (clientId: string, callsling: FacadePhoneSources) =>
  clientContacts({ clientId, rows: [], global: null, callsling }).fields.find(
    (f) => f.kind === "facade_phone",
  );

describe("Facade phones", () => {
  it("are the numbers seen for the Client's own CallSling company, ours, from CallSling", () => {
    const field = facadePhones(FLYING_COW, {
      companies: [
        company("20", FLYING_COW, "Flying Cow"),
        company("30", NU_SUNN),
        company("40", null),
      ],
      numbers: [
        seen("+15550100802", "20", "Flying Cow"),
        seen("+15550100901", "30"),
        seen("+15550100801", "20", "Flying Cow"),
        // A company linked to no Client, or not in the companies table yet.
        seen("+15550100701", "40"),
        seen("+15550100601", "50"),
      ],
    });

    expect(field).toEqual({
      kind: "facade_phone",
      label: "Facade phone",
      ownership: "ours",
      origin: "CallSling",
      empty: "none yet",
      contacts: [
        {
          value: "+15550100801",
          forwardsTo: [],
          unconfirmed: false,
          company: { id: "20", name: "Flying Cow" },
        },
        {
          value: "+15550100802",
          forwardsTo: [],
          unconfirmed: false,
          company: { id: "20", name: "Flying Cow" },
        },
      ],
    });
  });

  it("are both companies' numbers for a Client with two, as Art has", () => {
    const field = facadePhones(ART, {
      companies: [
        company("43545", ART, "Art Electric & HVAC"),
        company("43605", ART, "Art HVAC"),
        company("20", FLYING_COW),
      ],
      numbers: [
        seen("+15550100803", "43605", "Art HVAC"),
        seen("+15550100801", "43545", "Art Electric & HVAC"),
        seen("+15550100802", "20"),
      ],
    });

    expect(field?.contacts.map((c) => [c.value, c.company])).toEqual([
      ["+15550100801", { id: "43545", name: "Art Electric & HVAC" }],
      ["+15550100803", { id: "43605", name: "Art HVAC" }],
    ]);
  });

  it('say "No CallSling" for a Client no CallSling company is linked to', () => {
    const field = facadePhones(NU_SUNN, {
      companies: [company("20", FLYING_COW)],
      numbers: [seen("+15550100801", "20")],
    });

    expect(field?.empty).toBe("no callsling");
    expect(field?.contacts).toEqual([]);
  });

  it("are none yet for a linked company no call has reached the app from", () => {
    const field = facadePhones(FLYING_COW, {
      companies: [company("20", FLYING_COW)],
      numbers: [seen("+15550100901", "30")],
    });

    expect(field?.empty).toBe("none yet");
    expect(field?.contacts).toEqual([]);
  });
});
