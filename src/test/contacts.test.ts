import { describe, expect, it } from "vitest";
import type { StoredApiRow } from "@/lib/callsling";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import { clientContacts, globalSettings, type ContactRow, type GlobalRow } from "@/lib/contacts";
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
const NO_CALLSLING = { companies: [], seenNumbers: [], apiRows: [], numbers: [] };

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
        origin: null,
        empty: "None yet",
        contacts: [],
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
        origin: null,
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
      ["Own email", null, []],
      ["Facade phone", "CallSling", []],
      ["Own phone", null, []],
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
) {
  const { numbers: seenNumbers } = routeMessages({ deliveries, apiRows, companies, numbers });
  return clientContacts({
    clientId,
    rows: [],
    global: null,
    companies,
    seenNumbers,
    apiRows,
    numbers,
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
