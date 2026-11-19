import { describe, expect, it } from "vitest";
import type { StoredApiRow } from "@/lib/callsling";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import {
  clientContacts,
  configHistory,
  globalSettings,
  ownContactProblem,
  ringToCheck,
  type ConfigChangeRow,
  type ContactRow,
  type GlobalRow,
  type RingToRow,
} from "@/lib/contacts";
import { routeMessages } from "@/lib/routing";
import { apiRow, callPayload, delivery } from "./fixtures/deliveries";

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
    id: `${clientId}-${kind}-${value}`,
    client_id: clientId,
    kind,
    value,
    forwards_to: [],
    status: "confirmed",
    origin: "server read",
    origin_date: "2026-10-29",
    ...more,
  };
}

// A Client with no CallSling, for the tests about the server read.
const NO_CALLSLING = { companies: [], seenNumbers: [], apiRows: [], numbers: [], ringTos: [] };

function globalRow(more: Partial<GlobalRow> = {}): GlobalRow {
  return {
    forward_to: [],
    origin: "server read",
    origin_date: "2026-10-29",
    ...more,
  };
}

describe("clientContacts", () => {
  it("gives a Client's Facade emails with today's forwards, as read from our servers", () => {
    const view = clientContacts({
      ...NO_CALLSLING,
      clientId: FLYING_COW,
      global: null,
      rows: [
        row(FLYING_COW, "facade_email", "info@cow.example", {
          forwards_to: ["owner@cow.example", "copies@agency.example"],
        }),
        row(FLYING_COW, "facade_email", "lsa@cow.example", { forwards_to: ["owner@cow.example"] }),
        row(NU_SUNN, "facade_email", "info@sun.example"),
      ],
    });

    expect(view.fields).toEqual([
      {
        kind: "facade_email",
        label: "Facade email",
        ownership: "ours",
        editable: false,
        origin: "Server read, 29 Oct",
        empty: "None yet",
        contacts: [
          {
            value: "info@cow.example",
            forwardsTo: ["owner@cow.example", "copies@agency.example"],
            unconfirmed: false,
          },
          { value: "lsa@cow.example", forwardsTo: ["owner@cow.example"], unconfirmed: false },
        ],
      },
      {
        kind: "own_email",
        label: "Own email",
        ownership: "theirs",
        editable: true,
        origin: "Edited here",
        empty: "None yet",
        contacts: [],
      },
      {
        kind: "facade_phone",
        label: "Facade phone",
        ownership: "ours",
        editable: false,
        origin: "CallSling",
        empty: "No CallSling",
        contacts: [],
      },
      {
        kind: "own_phone",
        label: "Own phone",
        ownership: "theirs",
        editable: true,
        origin: "Edited here",
        empty: "None yet",
        contacts: [],
      },
    ]);
    expect(view.asOf).toEqual({ date: "2026-10-29", label: "29 Oct" });
  });

  it('gives a Client the server read found nothing for every field with no contacts, for "none yet"', () => {
    const view = clientContacts({
      ...NO_CALLSLING,
      clientId: FLYING_COW,
      global: null,
      rows: [row(NU_SUNN, "facade_email", "info@sun.example")],
    });

    expect(view.fields.map((f) => [f.label, f.origin, f.contacts])).toEqual([
      ["Facade email", null, []],
      ["Own email", "Edited here", []],
      ["Facade phone", "CallSling", []],
      ["Own phone", "Edited here", []],
    ]);
    // The read still has a date, so the page can say when it was read.
    expect(view.asOf).toEqual({ date: "2026-10-29", label: "29 Oct" });
  });

  it("is as of the newest read", () => {
    const view = clientContacts({
      ...NO_CALLSLING,
      clientId: FLYING_COW,
      global: null,
      rows: [
        row(FLYING_COW, "facade_email", "info@cow.example", { origin_date: "2026-11-02" }),
        row(NU_SUNN, "facade_email", "info@sun.example"),
      ],
    });

    expect(view.asOf).toEqual({ date: "2026-11-02", label: "2 Nov" });
    expect(view.fields[0]?.origin).toBe("Server read, 2 Nov");
  });

  it("keeps an unconfirmed value unconfirmed, and lists several by value", () => {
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

  it("has no as-of date when nothing has been read for any Client", () => {
    expect(
      clientContacts({ ...NO_CALLSLING, clientId: FLYING_COW, rows: [], global: null }).asOf,
    ).toBeNull();
  });

  it("gives every Client the Global forward and the spam check, as of the Global read", () => {
    const global = globalRow({
      forward_to: ["copies@agency.example"],
      origin_date: "2026-11-02",
    });
    const rows = [row(FLYING_COW, "facade_email", "info@cow.example")];

    for (const clientId of [FLYING_COW, NU_SUNN, "client-with-nothing-read"])
      expect(clientContacts({ ...NO_CALLSLING, clientId, rows, global }).fromGlobal).toEqual({
        asOf: { date: "2026-11-02", label: "2 Nov" },
        origin: "Server read, 2 Nov",
        forwardTo: ["copies@agency.example"],
        spamCheck: "not yet",
      });
  });

  it("gives a Client no Global forward before Global is read, and still no spam check", () => {
    expect(
      clientContacts({ ...NO_CALLSLING, clientId: FLYING_COW, rows: [], global: null }).fromGlobal,
    ).toEqual({
      asOf: null,
      origin: null,
      forwardTo: [],
      spamCheck: "not yet",
    });
  });
});

// Own email and Own phone are edited on the config page (#108): they start "none yet", and a
// value typed there can be changed or removed.
describe("clientContacts' Own email and Own phone", () => {
  it("list what was typed in the app, each with what changing or removing it needs, under the read's date", () => {
    const view = clientContacts({
      ...NO_CALLSLING,
      clientId: FLYING_COW,
      global: null,
      rows: [
        row(FLYING_COW, "facade_email", "info@cow.example"),
        row(FLYING_COW, "own_email", "owner@cow.example", {
          id: "contact-1",
          origin: "app",
          origin_date: "2026-11-04",
        }),
        row(FLYING_COW, "own_phone", "(214) 555-0100", {
          id: "contact-2",
          origin: "app",
          origin_date: "2026-11-04",
        }),
        row(NU_SUNN, "own_email", "owner@sun.example", {
          origin: "app",
          origin_date: "2026-11-04",
        }),
      ],
    });

    const own = view.fields.filter((f) => f.editable);
    expect(own.map((f) => [f.label, f.origin, f.contacts])).toEqual([
      [
        "Own email",
        "Edited here",
        [{ id: "contact-1", value: "owner@cow.example", forwardsTo: [], unconfirmed: false }],
      ],
      [
        "Own phone",
        "Edited here",
        [{ id: "contact-2", value: "(214) 555-0100", forwardsTo: [], unconfirmed: false }],
      ],
    ]);
    // What was typed in the app isn't a read of our servers.
    expect(view.asOf).toEqual({ date: "2026-10-29", label: "29 Oct" });
  });

  it("are the only fields edited here", () => {
    const view = clientContacts({ ...NO_CALLSLING, clientId: FLYING_COW, global: null, rows: [] });
    expect(view.fields.map((f) => [f.label, f.editable])).toEqual([
      ["Facade email", false],
      ["Own email", true],
      ["Facade phone", false],
      ["Own phone", true],
    ]);
  });
});

describe("ownContactProblem", () => {
  const typed = [
    { id: "contact-1", value: "Owner@Cow.example", forwardsTo: [], unconfirmed: false },
  ];
  const phones = [{ id: "contact-2", value: "(214) 555-0100", forwardsTo: [], unconfirmed: false }];

  it("takes an email address and a phone number of ten digits or more", () => {
    expect(ownContactProblem("own_email", " office@cow.example ", typed)).toBeNull();
    expect(ownContactProblem("own_phone", "+1 469 555 0101", phones)).toBeNull();
  });

  it("refuses an empty value, an email with no @ and domain, and a phone with too few digits", () => {
    expect(ownContactProblem("own_email", "  ", [])).toBe("Type an email address.");
    expect(ownContactProblem("own_email", "owner.cow.example", [])).toBe(
      "That isn't an email address.",
    );
    expect(ownContactProblem("own_email", "owner@cow", [])).toBe("That isn't an email address.");
    expect(ownContactProblem("own_phone", "", [])).toBe("Type a phone number.");
    expect(ownContactProblem("own_phone", "555-0100", [])).toBe(
      "A phone number needs at least 10 digits.",
    );
  });

  it("refuses one the Client already has, ignoring case and how a number is written", () => {
    expect(ownContactProblem("own_email", "owner@cow.EXAMPLE", typed)).toBe(
      "Own email already has owner@cow.EXAMPLE.",
    );
    expect(ownContactProblem("own_phone", "214.555.0100", phones)).toBe(
      "Own phone already has 214.555.0100.",
    );
  });

  it("takes the value a contact already has when that contact is the one being changed", () => {
    expect(ownContactProblem("own_email", "owner@cow.example", typed, "contact-1")).toBeNull();
  });
});

// A Client's History (#108): every change to its config, newest first, with who and when.
describe("configHistory", () => {
  function entry(id: number, more: Partial<ConfigChangeRow>): ConfigChangeRow {
    return {
      id,
      client_id: FLYING_COW,
      table_name: "client_contacts",
      row_id: "contact-1",
      field: "own_email",
      change: "added",
      before: null,
      after: null,
      changed_by: "stefan@example.com",
      changed_at: `2026-11-04T15:0${id}:00Z`,
      ...more,
    };
  }

  it("says what changed, who changed it and when, newest first, for this Client only", () => {
    const history = configHistory(
      [
        entry(1, {
          table_name: "client_contacts",
          row_id: null,
          field: null,
          change: "server read",
          after: "2026-10-29",
          changed_by: null,
          changed_at: "2026-10-29T18:00:00Z",
        }),
        entry(2, { change: "added", after: "owner@cow.example" }),
        entry(3, { change: "changed", before: "owner@cow.example", after: "boss@cow.example" }),
        entry(4, { field: "own_phone", change: "added", after: "(214) 555-0100" }),
        entry(5, { change: "removed", before: "boss@cow.example" }),
        entry(6, { client_id: NU_SUNN, after: "owner@sun.example" }),
      ],
      FLYING_COW,
    );

    expect(history).toEqual([
      {
        id: 5,
        at: "2026-11-04T15:05:00Z",
        who: "stefan@example.com",
        what: "Own email removed: boss@cow.example",
      },
      {
        id: 4,
        at: "2026-11-04T15:04:00Z",
        who: "stefan@example.com",
        what: "Own phone added: (214) 555-0100",
      },
      {
        id: 3,
        at: "2026-11-04T15:03:00Z",
        who: "stefan@example.com",
        what: "Own email changed from owner@cow.example to boss@cow.example",
      },
      {
        id: 2,
        at: "2026-11-04T15:02:00Z",
        who: "stefan@example.com",
        what: "Own email added: owner@cow.example",
      },
      { id: 1, at: "2026-10-29T18:00:00Z", who: null, what: "Read from our servers, 29 Oct" },
    ]);
  });

  it("keeps the order the database wrote two entries of the same moment in", () => {
    const at = "2026-11-04T15:00:00Z";
    const history = configHistory(
      [
        entry(7, { change: "added", after: "a@cow.example", changed_at: at }),
        entry(8, { change: "added", after: "b@cow.example", changed_at: at }),
      ],
      FLYING_COW,
    );
    expect(history.map((e) => e.id)).toEqual([8, 7]);
  });

  it("says when a CallSling company was linked or unlinked, and a Facade email's forwarding changed", () => {
    const link = { table_name: "callsling_companies", row_id: "43373", field: "callsling_company" };
    const history = configHistory(
      [
        entry(1, { ...link, change: "added", after: "Flying Cow Roofing (Company 43373)" }),
        entry(2, { ...link, change: "removed", before: "Flying Cow Roofing (Company 43373)" }),
        entry(3, {
          field: "forwards_to",
          change: "changed",
          before: "info@cow.example → nowhere",
          after: "info@cow.example → owner@cow.example",
          changed_by: null,
        }),
      ],
      FLYING_COW,
    );
    expect(history.map((e) => e.what)).toEqual([
      "Facade email forwarding changed from info@cow.example → nowhere to info@cow.example → owner@cow.example",
      "CallSling company removed: Flying Cow Roofing (Company 43373)",
      "CallSling company added: Flying Cow Roofing (Company 43373)",
    ]);
  });

  // #225: a number given a company linked to this Client, or taken off it.
  it("says when a CallSling number came to the Client or left it", () => {
    const number = {
      table_name: "callsling_numbers",
      row_id: "20170334",
      field: "callsling_number",
    };
    const history = configHistory(
      [
        entry(1, {
          ...number,
          change: "added",
          after: "+15550000601 (Number 20170334)",
          changed_by: null,
        }),
        entry(2, { ...number, change: "removed", before: "+15550000601 (Number 20170334)" }),
      ],
      FLYING_COW,
    );
    expect(history.map((e) => e.what)).toEqual([
      "CallSling number removed: +15550000601 (Number 20170334)",
      "CallSling number added: +15550000601 (Number 20170334)",
    ]);
  });

  it("says what a Client's Jobs CRM, how Jobs come in and our access changed to", () => {
    const client = { table_name: "clients", row_id: FLYING_COW, change: "changed" as const };
    const history = configHistory(
      [
        entry(1, { ...client, field: "jobs_crm", after: "AccuLynx" }),
        entry(2, { ...client, field: "jobs_intake", before: "unknown", after: "API" }),
        entry(3, { ...client, field: "jobs_access", before: "none", after: "asked" }),
        entry(4, { ...client, field: "jobs_crm", before: "AccuLynx", after: null }),
      ],
      FLYING_COW,
    );
    expect(history.map((e) => e.what)).toEqual([
      "Jobs CRM cleared, was AccuLynx",
      "Our access to the Jobs CRM changed from none to asked",
      "How Jobs come in changed from unknown to API",
      "Jobs CRM set to AccuLynx",
    ]);
  });

  it("says a Jobs CRM key was set or removed, and never what it was", () => {
    const key = { table_name: "jobs_crm_keys", row_id: FLYING_COW, field: "jobs_crm_key" };
    const history = configHistory(
      [
        entry(1, { ...key, change: "added", after: "set" }),
        entry(2, { ...key, change: "changed", before: "set", after: "set" }),
        entry(3, { ...key, change: "removed", before: "set" }),
      ],
      FLYING_COW,
    );
    expect(history.map((e) => e.what)).toEqual([
      "Jobs CRM key removed",
      "Jobs CRM key set",
      "Jobs CRM key set",
    ]);
  });

  it("says when a Facade phone's ring-to number was set, changed or cleared", () => {
    const ringTo = { table_name: "facade_phone_ring_tos", row_id: "501", field: "ring_to" };
    const history = configHistory(
      [
        entry(1, {
          ...ringTo,
          change: "changed",
          before: "+15550100001 → not set",
          after: "+15550100001 → (214) 555-0100",
        }),
        entry(2, {
          ...ringTo,
          change: "changed",
          before: "+15550100001 → (214) 555-0100",
          after: "+15550100001 → not set",
        }),
      ],
      FLYING_COW,
    );
    expect(history.map((e) => e.what)).toEqual([
      "Ring-to number changed from +15550100001 → (214) 555-0100 to +15550100001 → not set",
      "Ring-to number changed from +15550100001 → not set to +15550100001 → (214) 555-0100",
    ]);
  });

  it("says when a contact's status changed, outside the app", () => {
    const history = configHistory(
      [
        entry(1, {
          field: "status",
          change: "changed",
          before: "office@cow.example (confirmed)",
          after: "office@cow.example (unconfirmed)",
          changed_by: null,
        }),
      ],
      FLYING_COW,
    );
    expect(history.map((e) => e.what)).toEqual([
      "Status changed from office@cow.example (confirmed) to office@cow.example (unconfirmed)",
    ]);
  });

  it("says when a Client's business details changed and when it was marked inactive or active", () => {
    const client = { table_name: "clients", row_id: FLYING_COW } as const;
    const history = configHistory(
      [
        entry(1, { ...client, field: "trade", change: "changed", after: "Roofing" }),
        entry(2, {
          ...client,
          field: "service_area",
          change: "changed",
          before: "Dallas",
          after: "Dallas–Fort Worth",
        }),
        entry(3, { ...client, field: "owner_name", change: "changed", before: "Pat Example" }),
        entry(4, {
          ...client,
          field: "active",
          change: "changed",
          before: "active",
          after: "inactive",
        }),
        entry(5, {
          ...client,
          field: "active",
          change: "changed",
          before: "inactive",
          after: "active",
        }),
      ],
      FLYING_COW,
    );
    expect(history.map((e) => e.what)).toEqual([
      "Marked active",
      "Marked inactive",
      "Owner's name cleared, was Pat Example",
      "Service area changed from Dallas to Dallas–Fort Worth",
      "Trade set to Roofing",
    ]);
  });

  it("says how a Client was added, renamed and flagged", () => {
    const client = { table_name: "clients", row_id: FLYING_COW } as const;
    const history = configHistory(
      [
        entry(1, { ...client, field: "name", change: "added", after: "WB Roofing" }),
        entry(2, {
          ...client,
          field: "name",
          change: "changed",
          before: "WB Roofing",
          after: "Flying Cow Roofing",
        }),
        entry(3, { ...client, field: "flag", change: "changed", after: "Which phone?" }),
        entry(4, {
          ...client,
          field: "flag",
          change: "changed",
          before: "Which phone?",
          changed_by: null,
        }),
      ],
      FLYING_COW,
    );
    expect(history.map((e) => [e.what, e.who])).toEqual([
      ["Flag cleared, was Which phone?", null],
      ["Flag set to Which phone?", "stefan@example.com"],
      ["Name changed from WB Roofing to Flying Cow Roofing", "stefan@example.com"],
      ["Added as a Client named WB Roofing", "stefan@example.com"],
    ]);
  });
});

// Facade phones (#110) are every tracking number CallSling's API lists for the CallSling companies
// linked to the Client, plus any routing has seen only in deliveries so far. Made-up companies,
// campaigns, numbers and ids.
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

// A tracking number as `tracking-numbers` lists it, and a campaign as `all-campaigns` does.
function trackingNumber(
  id: number,
  companyId: number,
  campaignId: number,
  phone: string,
  status: "Active" | "Inactive" = "Active",
) {
  return apiRow(`tn-${id}`, "tracking_number", {
    campaign_id: campaignId,
    company_id: companyId,
    tracking_number_id: id,
    tracking_phone_number: phone,
    number_status: status,
  });
}

function campaign(id: number, name: string) {
  return apiRow(`camp-${id}`, "campaign", {
    campaign_id: id,
    campaign_name: name,
    status: "active",
    time_zone: "US/Central",
  });
}

// The contact view as the config page builds it: the stored API rows, the numbers table, routing's
// seen numbers and the links.
function contactViewFor(
  clientId: string,
  companies: CallSlingCompany[],
  deliveries = CALLS,
  apiRows: StoredApiRow[] = [],
  numbers: CallSlingNumber[] = [],
  { rows = [], ringTos = [] }: { rows?: ContactRow[]; ringTos?: RingToRow[] } = {},
) {
  const { numbers: seenNumbers } = routeMessages({ deliveries, apiRows, companies, numbers });
  return clientContacts({
    clientId,
    rows,
    global: null,
    companies,
    seenNumbers,
    apiRows,
    numbers,
    ringTos,
  });
}

// A number's row in the numbers table, which gives routing its company.
function numberRow(id: number, phone: string, companyId: string): CallSlingNumber {
  return {
    tracking_number_id: String(id),
    phone_number: phone,
    company_id: companyId,
    source: null,
  };
}

const COMPANY_100 = { id: "100", name: "Company 100" };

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
  it("are every number CallSling lists for the Client's companies, active or inactive, called or not, under campaign and company", () => {
    const companies = [company("100", FLYING_COW), company("200", NU_SUNN)];
    const apiRows = [
      trackingNumber(501, 100, 10, "+15550100001"),
      trackingNumber(503, 100, 11, "+15550100003", "Inactive"),
      trackingNumber(601, 200, 20, "+15550200001"),
      campaign(10, "WB Roofing"),
      campaign(11, "WB Roofing old"),
      campaign(20, "Nu Sunn"),
    ];

    expect(facadePhone(contactViewFor(FLYING_COW, companies, [], apiRows))?.contacts).toEqual([
      {
        value: "+15550100001",
        forwardsTo: [],
        unconfirmed: false,
        callsling: {
          trackingNumberId: "501",
          campaign: { id: "10", name: "WB Roofing" },
          company: COMPANY_100,
          listed: true,
          status: "active",
        },
      },
      {
        value: "+15550100003",
        forwardsTo: [],
        unconfirmed: false,
        callsling: {
          trackingNumberId: "503",
          campaign: { id: "11", name: "WB Roofing old" },
          company: COMPANY_100,
          listed: true,
          status: "inactive",
        },
      },
    ]);
  });

  it("still list a number seen only in a delivery, under the campaign it named, with no status until CallSling lists it", () => {
    const companies = [company("100", FLYING_COW), company("200", NU_SUNN)];
    // 501 is in CallSling's list; 502 has had a call but isn't listed yet.
    const apiRows = [trackingNumber(501, 100, 10, "+15550100001"), campaign(10, "WB Roofing")];

    expect(facadePhone(contactViewFor(FLYING_COW, companies, CALLS, apiRows))).toEqual({
      kind: "facade_phone",
      label: "Facade phone",
      ownership: "ours",
      editable: false,
      origin: "CallSling",
      empty: "None yet",
      contacts: [
        {
          value: "+15550100002",
          forwardsTo: [],
          unconfirmed: false,
          callsling: {
            trackingNumberId: "502",
            // The link names no campaign, so the delivery's is shown.
            campaign: { id: "10", name: "RoyalBully Agency" },
            company: COMPANY_100,
            listed: false,
            status: null,
          },
        },
        {
          value: "+15550100001",
          forwardsTo: [],
          unconfirmed: false,
          callsling: {
            trackingNumberId: "501",
            campaign: { id: "10", name: "WB Roofing" },
            company: COMPANY_100,
            listed: true,
            status: "active",
          },
        },
      ],
    });
  });

  it("tell a listed number CallSling gave no status from one it doesn't list yet", () => {
    const companies = [company("100", FLYING_COW)];
    const unreadable = apiRow("tn-504", "tracking_number", {
      campaign_id: 10,
      company_id: 100,
      tracking_number_id: 504,
      tracking_phone_number: "+15550100004",
    });

    expect(
      facadePhone(contactViewFor(FLYING_COW, companies, CALLS, [unreadable]))?.contacts.map((c) => [
        c.value,
        c.callsling?.status,
        c.callsling?.listed,
      ]),
    ).toEqual([
      ["+15550100004", null, true],
      ["+15550100001", null, false],
      ["+15550100002", null, false],
    ]);
  });

  it("list both campaigns' numbers for a Client with two, as Art Electric & HVAC has", () => {
    const companies = [company("100", ART), company("300", ART), company("200", NU_SUNN)];
    const apiRows = [
      trackingNumber(511, 100, 10, "+15550100011"),
      trackingNumber(711, 300, 30, "+15550300011", "Inactive"),
      trackingNumber(611, 200, 20, "+15550200011"),
      campaign(10, "Art Electric & HVAC"),
      campaign(30, "Art HVAC"),
      campaign(20, "Nu Sunn"),
    ];

    expect(
      facadePhone(contactViewFor(ART, companies, [], apiRows))?.contacts.map((c) => [
        c.callsling?.campaign?.name,
        c.value,
        c.callsling?.status,
      ]),
    ).toEqual([
      ["Art Electric & HVAC", "+15550100011", "active"],
      ["Art HVAC", "+15550300011", "inactive"],
    ]);
  });

  it("leave out a number whose company is linked to no Client, listed or only delivered", () => {
    const companies = [company("100", FLYING_COW), company("999", null)];
    const apiRows = [trackingNumber(902, 999, 90, "+15550999002")];

    for (const clientId of [FLYING_COW, NU_SUNN])
      expect(
        facadePhone(contactViewFor(clientId, companies, CALLS, apiRows))?.contacts.map(
          (c) => c.value,
        ),
      ).not.toContain("+15550999002");
    expect(
      facadePhone(contactViewFor(FLYING_COW, companies, CALLS, apiRows))?.contacts.map(
        (c) => c.value,
      ),
    ).not.toContain("+15550999001");
  });

  it("follow a listed number to the company the numbers table gives it, so it counts for one Client only", () => {
    const companies = [company("100", FLYING_COW), company("200", NU_SUNN)];
    // CallSling now lists 501 under Nu Sunn's company; the numbers table still has Flying Cow's.
    const apiRows = [trackingNumber(501, 200, 20, "+15550100001")];
    const numbers = [numberRow(501, "+15550100001", "100")];
    const phonesOf = (clientId: string) =>
      facadePhone(contactViewFor(clientId, companies, [], apiRows, numbers))?.contacts.map(
        (c) => c.value,
      );

    expect(phonesOf(FLYING_COW)).toEqual(["+15550100001"]);
    expect(phonesOf(NU_SUNN)).toEqual([]);
  });

  it("follow a number seen only in deliveries to the numbers table's company too, not its calls'", () => {
    const companies = [company("100", FLYING_COW), company("200", NU_SUNN)];
    // 502's calls name Flying Cow's company; the numbers table has it under Nu Sunn's.
    const numbers = [numberRow(502, "+15550100002", "200")];
    const phonesOf = (clientId: string) =>
      facadePhone(contactViewFor(clientId, companies, CALLS, [], numbers))?.contacts.map(
        (c) => c.value,
      );

    expect(phonesOf(FLYING_COW)).toEqual(["+15550100001"]);
    expect(phonesOf(NU_SUNN)).toEqual(["+15550100002", "+15550200001"]);
  });

  it("keep two companies of one name apart, as Art Electric & HVAC's are", () => {
    const companies = [
      { ...company("100", ART), company_name: "Art Electric & HVAC" },
      { ...company("300", ART), company_name: "Art Electric & HVAC" },
    ];
    const apiRows = [
      trackingNumber(511, 100, 10, "+15550100011"),
      trackingNumber(711, 300, 30, "+15550300011"),
      campaign(10, "Art"),
      campaign(30, "Art"),
    ];

    expect(
      facadePhone(contactViewFor(ART, companies, [], apiRows))?.contacts.map((c) => [
        c.callsling?.campaign,
        c.callsling?.company,
      ]),
    ).toEqual([
      [
        { id: "10", name: "Art" },
        { id: "100", name: "Art Electric & HVAC" },
      ],
      [
        { id: "30", name: "Art" },
        { id: "300", name: "Art Electric & HVAC" },
      ],
    ]);
  });

  it('say "No CallSling" for a Client with no CallSling company', () => {
    const companies = [company("100", FLYING_COW), company("999", null)];

    expect(facadePhone(contactViewFor(NU_SUNN, companies))).toMatchObject({
      empty: "No CallSling",
      contacts: [],
    });
  });

  it('say "None yet" for a Client whose company no call has reached the app for', () => {
    const companies = [company("100", FLYING_COW), company("400", NU_SUNN)];

    expect(facadePhone(contactViewFor(NU_SUNN, companies))).toMatchObject({
      empty: "None yet",
      contacts: [],
    });
  });
});

describe("ringToCheck", () => {
  it("matches the Own phone by digits only, however either is written", () => {
    expect(ringToCheck("(214) 555-0100", ["2145550100"])).toBe("matches");
    expect(ringToCheck("214.555.0100", ["(214) 555-0100"])).toBe("matches");
    // CallSling writes numbers with the country code; staff often don't.
    expect(ringToCheck("+1 214 555 0100", ["(214) 555-0100"])).toBe("matches");
  });

  it("matches when any one of the Client's Own phones is the number", () => {
    expect(ringToCheck("(214) 555-0101", ["(214) 555-0100", "(214) 555-0101"])).toBe("matches");
  });

  it("differs from every Own phone, or when the Client has no Own phone to match", () => {
    expect(ringToCheck("(214) 555-0199", ["(214) 555-0100"])).toBe("differs");
    expect(ringToCheck("(214) 555-0199", [])).toBe("differs");
  });

  it("is not set when no ring-to number is typed", () => {
    expect(ringToCheck(null, ["(214) 555-0100"])).toBe("not set");
    expect(ringToCheck(null, [])).toBe("not set");
  });
});

describe("clientContacts' ring-to numbers", () => {
  const companies = [company("100", FLYING_COW), company("200", NU_SUNN)];
  const apiRows = [
    trackingNumber(501, 100, 10, "+15550100001"),
    trackingNumber(503, 100, 10, "+15550100003"),
    trackingNumber(504, 100, 10, "+15550100004"),
  ];
  // A number's row in the database's facade_phone_ring_tos_by_client: the Client its company is
  // linked to now, and where it rings.
  const ringTo = (id: number, value: string | null, clientId = FLYING_COW): RingToRow => ({
    tracking_number_id: String(id),
    client_id: clientId,
    phone_number: `+1555010000${id % 10}`,
    ring_to: value,
  });
  const ringTosOf = (rows: ContactRow[], ringTos: RingToRow[]) =>
    facadePhone(
      contactViewFor(FLYING_COW, companies, [], apiRows, [], { rows, ringTos }),
    )?.contacts.map((c) => [c.value, c.ringTo]);

  it("give each Facade phone where it rings, checked against the Client's Own phones", () => {
    expect(
      ringTosOf(
        [row(FLYING_COW, "own_phone", "(214) 555-0100", { origin: "app" })],
        [ringTo(501, "214-555-0100"), ringTo(503, "(214) 555-0199"), ringTo(504, null)],
      ),
    ).toEqual([
      ["+15550100001", { value: "214-555-0100", check: "matches" }],
      ["+15550100003", { value: "(214) 555-0199", check: "differs" }],
      ["+15550100004", { value: null, check: "not set" }],
    ]);
  });

  it("compare with this Client's Own phones only, not another Client's", () => {
    expect(
      ringTosOf(
        [row(NU_SUNN, "own_phone", "(214) 555-0100", { origin: "app" })],
        [ringTo(501, "(214) 555-0100")],
      )?.[0],
    ).toEqual(["+15550100001", { value: "(214) 555-0100", check: "differs" }]);
  });

  // Review 3 of #152, F3: which Client a ring-to is decided once, in the database, for the page,
  // History and Health alike. A number the database doesn't have under this Client gets no
  // ring-to here, however the page found it, so the page never shows or takes one Health and
  // History would put elsewhere.
  it("give no ring-to to a number the database doesn't have as this Client's", () => {
    expect(
      ringTosOf(
        [row(FLYING_COW, "own_phone", "(214) 555-0100", { origin: "app" })],
        [ringTo(501, "(214) 555-0199", NU_SUNN), ringTo(503, "(214) 555-0100")],
      ),
    ).toEqual([
      ["+15550100001", undefined],
      ["+15550100003", { value: "(214) 555-0100", check: "matches" }],
      // Not in the numbers table yet: it gets its row from the fill-in, and a ring-to then.
      ["+15550100004", undefined],
    ]);
  });
});

describe("globalSettings", () => {
  it("is what the Global page shows, the same as each Client gets", () => {
    const global = globalRow({ forward_to: ["copies@agency.example", "backup@agency.example"] });

    expect(globalSettings(global)).toEqual({
      asOf: { date: "2026-10-29", label: "29 Oct" },
      origin: "Server read, 29 Oct",
      forwardTo: ["copies@agency.example", "backup@agency.example"],
      spamCheck: "not yet",
    });
    expect(
      clientContacts({ ...NO_CALLSLING, clientId: FLYING_COW, rows: [], global }).fromGlobal,
    ).toEqual(globalSettings(global));
  });
});
