import { describe, expect, it } from "vitest";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import { routeMessages } from "@/lib/routing";
import { callRow, storedImport, storedRow } from "./fixtures/call-reports";
import { callPayload, delivery } from "./fixtures/deliveries";

const FLYING_COW = "client-flying-cow";
const ART = "client-art";

function company(
  campaignId: string,
  clientId: string | null,
  names: Partial<CallSlingCompany> = {},
): CallSlingCompany {
  return {
    campaign_id: campaignId,
    campaign_name: `Campaign ${campaignId}`,
    company_name: `Company ${campaignId}`,
    company_id: null,
    client_id: clientId,
    ...names,
  };
}

function call(id: number, campaignId: number, companyId = campaignId + 1000) {
  return delivery(
    `d${id}`,
    callPayload(
      {
        call_id: id,
        company: { company_name: `CallSling company ${companyId}`, company_id: companyId },
        campaign: { campaign_name: `CallSling campaign ${campaignId}`, campaign_id: campaignId },
      },
      1792254678 - id * 60,
    ),
  );
}

const keys = (messages: { deliveryId: string | null }[]) => messages.map((m) => m.deliveryId);

describe("routeMessages", () => {
  it("sends a linked company's Messages to its Client", () => {
    const routed = routeMessages({
      deliveries: [call(1, 20), call(2, 30)],
      companies: [company("20", FLYING_COW), company("30", ART)],
    });

    expect(keys(routed.messagesFor(FLYING_COW))).toEqual(["d1"]);
    expect(keys(routed.messagesFor(ART))).toEqual(["d2"]);
  });

  it("merges two companies linked to one Client, newest first", () => {
    // Art Electric & HVAC: two CallSling companies, seeded as one Client.
    const routed = routeMessages({
      deliveries: [call(3, 20), call(1, 30), call(2, 20)],
      companies: [company("20", ART), company("30", ART)],
    });

    expect(keys(routed.messagesFor(ART))).toEqual(["d1", "d2", "d3"]);
  });

  it("moves a company's Messages when its link changes", () => {
    const deliveries = [call(1, 20)];

    const before = routeMessages({ deliveries, companies: [company("20", FLYING_COW)] });
    const after = routeMessages({ deliveries, companies: [company("20", ART)] });

    expect(keys(before.messagesFor(FLYING_COW))).toEqual(["d1"]);
    expect(keys(after.messagesFor(FLYING_COW))).toEqual([]);
    expect(keys(after.messagesFor(ART))).toEqual(["d1"]);
  });

  it("keeps an unlinked or unknown company's Messages in Unassigned, and in no Client's view", () => {
    const routed = routeMessages({
      deliveries: [call(1, 20), call(2, 30), call(3, 40)],
      companies: [company("20", FLYING_COW), company("30", null), company("50", ART)],
    });

    expect(keys(routed.unassigned.messages)).toEqual(["d2", "d3"]);
    expect(keys(routed.messagesFor(FLYING_COW))).toEqual(["d1"]);
    expect(keys(routed.messagesFor(ART))).toEqual([]);
  });

  it("keeps deliveries it can't read in Unassigned", () => {
    const routed = routeMessages({
      deliveries: [delivery("text", { event: "user.sms", sms: { body: "hi" } }), call(1, 20)],
      companies: [company("20", FLYING_COW)],
    });

    expect(routed.unassigned.messages).toEqual([]);
    expect(routed.unassigned.unread).toEqual([
      expect.objectContaining({ deliveryId: "text", reason: "Not a call" }),
    ]);
  });

  it("reports companies seen in deliveries but missing from the table, from their newest call", () => {
    const routed = routeMessages({
      deliveries: [
        call(1, 20),
        delivery(
          "newer",
          callPayload({
            call_id: 5,
            company: { company_name: "Renamed in CallSling", company_id: 77 },
            campaign: { campaign_name: "New campaign", campaign_id: 40 },
          }),
        ),
        call(6, 40, 77),
      ],
      companies: [company("20", FLYING_COW)],
    });

    expect(routed.unknownCompanies).toEqual([
      {
        campaignId: "40",
        campaignName: "New campaign",
        companyId: "77",
        companyName: "Renamed in CallSling",
        callCount: 2,
      },
    ]);
  });

  it("doesn't report a company the table has, linked or not", () => {
    const routed = routeMessages({
      deliveries: [call(1, 20), call(2, 30)],
      companies: [company("20", FLYING_COW), company("30", null)],
    });

    expect(routed.unknownCompanies).toEqual([]);
  });

  it("stops reporting an unknown company once it is linked, and sends its Messages to the Client", () => {
    // Linking a company known only from a delivery adds its row (#30).
    const deliveries = [call(1, 40)];

    const before = routeMessages({ deliveries, companies: [] });
    const after = routeMessages({ deliveries, companies: [company("40", ART)] });

    expect(before.unknownCompanies.map((c) => c.campaignId)).toEqual(["40"]);
    expect(after.unknownCompanies).toEqual([]);
    expect(keys(after.messagesFor(ART))).toEqual(["d1"]);
    expect(after.unassigned.messages).toEqual([]);
  });
});

// A call to one tracking number, for the Source tests.
function callTo(id: number, campaignId: number, numberId: number, phone = `+1555019${numberId}`) {
  return delivery(
    `d${id}`,
    callPayload(
      {
        call_id: id,
        tracking_number_id: numberId,
        tracking_phone_number: phone,
        company: { company_name: `CallSling company ${campaignId}`, company_id: campaignId + 1000 },
        campaign: { campaign_name: `CallSling campaign ${campaignId}`, campaign_id: campaignId },
      },
      1792254678 - id * 60,
    ),
  );
}

function number(id: number, source: string | null, phone = `+1555019${id}`): CallSlingNumber {
  return { tracking_number_id: String(id), phone_number: phone, source };
}

describe("a Client's Sources", () => {
  it("groups its Messages by their numbers' Source labels, with counts, most first", () => {
    // Two numbers share "Google Organic", across Art's two companies.
    const routed = routeMessages({
      deliveries: [callTo(1, 20, 501), callTo(2, 30, 502), callTo(3, 20, 503), callTo(4, 20, 501)],
      companies: [company("20", ART), company("30", ART)],
      numbers: [
        number(501, "Google Organic"),
        number(502, "Google Organic"),
        number(503, "AI Agent - FB"),
      ],
    });

    expect(routed.sourcesFor(ART)).toEqual([
      { name: "Google Organic", labelled: true, count: 3 },
      { name: "AI Agent - FB", labelled: true, count: 1 },
    ]);
  });

  it("names a number with no Source label by its phone number", () => {
    const routed = routeMessages({
      deliveries: [callTo(1, 20, 501, "+15550190001"), callTo(2, 20, 502, "+15550190002")],
      companies: [company("20", FLYING_COW)],
      // 502 has a row whose label was cleared.
      numbers: [number(502, null, "+15550190002")],
    });

    expect(routed.sourcesFor(FLYING_COW)).toEqual([
      { name: "+15550190001", labelled: false, count: 1 },
      { name: "+15550190002", labelled: false, count: 1 },
    ]);
  });

  it("filters a Client's Messages by Source, and gives each Message's Source", () => {
    const routed = routeMessages({
      deliveries: [callTo(1, 20, 501), callTo(2, 20, 502, "+15550190002"), callTo(3, 20, 501)],
      companies: [company("20", FLYING_COW)],
      numbers: [number(501, "AI Agent - FB")],
    });

    expect(keys(routed.messagesFor(FLYING_COW, "AI Agent - FB"))).toEqual(["d1", "d3"]);
    expect(keys(routed.messagesFor(FLYING_COW, "+15550190002"))).toEqual(["d2"]);
    expect(keys(routed.messagesFor(FLYING_COW))).toEqual(["d1", "d2", "d3"]);
    expect(routed.messagesFor(FLYING_COW).map(routed.sourceOf)).toEqual([
      "AI Agent - FB",
      "+15550190002",
      "AI Agent - FB",
    ]);
  });

  it("lists every tracking number seen in a delivery once, under its company, with its label", () => {
    const routed = routeMessages({
      deliveries: [
        // The newest call to 501 gives its phone number and company.
        callTo(1, 20, 501, "+15550190009"),
        callTo(2, 30, 502),
        callTo(3, 20, 501, "+15550190001"),
        // Campaign 40 isn't in the table, and isn't linked: its number is listed all the same.
        callTo(4, 40, 503),
      ],
      companies: [
        company("20", FLYING_COW, { company_name: "Flying Cow Roofing", campaign_name: "WB" }),
        company("30", null, { company_name: "Anderson Plumbing", campaign_name: "Anderson" }),
      ],
      numbers: [number(502, "Google Organic"), number(777, "Never called")],
    });

    expect(routed.numbers).toEqual([
      {
        trackingNumberId: "502",
        phoneNumber: "+1555019502",
        source: "Google Organic",
        campaignId: "30",
        campaignName: "Anderson",
        companyName: "Anderson Plumbing",
        callCount: 1,
      },
      {
        trackingNumberId: "503",
        phoneNumber: "+1555019503",
        source: null,
        campaignId: "40",
        campaignName: "CallSling campaign 40",
        companyName: "CallSling company 40",
        callCount: 1,
      },
      {
        trackingNumberId: "501",
        phoneNumber: "+15550190009",
        source: null,
        campaignId: "20",
        campaignName: "WB",
        companyName: "Flying Cow Roofing",
        callCount: 2,
      },
    ]);
  });

  it("has no Sources for a Client nothing is linked to", () => {
    const routed = routeMessages({
      deliveries: [callTo(1, 20, 501)],
      companies: [company("20", null)],
      numbers: [number(501, "Google Organic")],
    });

    expect(routed.sourcesFor(FLYING_COW)).toEqual([]);
  });
});

// #30 and #32 discover companies and numbers from every delivery, not only from the Messages the
// app can read (review of #27, 2026-10-18).
describe("discovery from every delivery", () => {
  it("finds a company and a number in a delivery it can't read as a Message", () => {
    const noCallId = callPayload({
      call_id: null,
      tracking_number_id: 503,
      tracking_phone_number: "+15550190503",
      company: { company_name: "Only in an unread delivery", company_id: 77 },
      campaign: { campaign_name: "Unread campaign", campaign_id: 40 },
    });
    const routed = routeMessages({
      deliveries: [delivery("unread", noCallId), callTo(1, 20, 501)],
      companies: [company("20", FLYING_COW)],
    });

    expect(routed.unassigned.unread).toEqual([
      expect.objectContaining({ deliveryId: "unread", reason: "No call id" }),
    ]);
    expect(routed.unknownCompanies).toEqual([
      {
        campaignId: "40",
        campaignName: "Unread campaign",
        companyId: "77",
        companyName: "Only in an unread delivery",
        callCount: 1,
      },
    ]);
    expect(routed.numbers.map((n) => [n.trackingNumberId, n.campaignId, n.callCount])).toEqual([
      ["501", "20", 1],
      ["503", "40", 1],
    ]);
  });

  it("finds a company and a number named only in an earlier delivery of a call, and shows the call once", () => {
    // Call 5 was sent three times. The first delivery named campaign 40 and number 503; the two
    // later ones, the newest of which is shown, name campaign 20 and number 501.
    const sent = (id: string, receivedAt: string, campaignId: number, numberId: number) =>
      delivery(
        id,
        callPayload({
          call_id: 5,
          tracking_number_id: numberId,
          tracking_phone_number: `+1555019${numberId}`,
          company: {
            company_name: `CallSling company ${campaignId}`,
            company_id: campaignId + 1000,
          },
          campaign: { campaign_name: `CallSling campaign ${campaignId}`, campaign_id: campaignId },
        }),
        receivedAt,
      );
    const routed = routeMessages({
      deliveries: [
        sent("latest", "2026-10-17T16:33:00Z", 20, 501),
        sent("again", "2026-10-17T16:32:00Z", 20, 501),
        sent("first", "2026-10-17T16:31:00Z", 40, 503),
      ],
      companies: [company("20", FLYING_COW)],
    });

    expect(keys(routed.messagesFor(FLYING_COW))).toEqual(["latest"]);
    expect(routed.unassigned.messages).toEqual([]);
    expect(routed.unknownCompanies.map((c) => [c.campaignId, c.companyName, c.callCount])).toEqual([
      ["40", "CallSling company 40", 1],
    ]);
    expect(routed.numbers.map((n) => [n.trackingNumberId, n.campaignId, n.callCount])).toEqual([
      ["503", "40", 1],
      ["501", "20", 1],
    ]);
  });
});

// #43: the rows of live Call Reports imports become Messages beside the webhook's deliveries.
describe("imported calls", () => {
  const ROYAL = "client-royal-bully";
  const royalBully = company("10", ROYAL, {
    campaign_name: "RoyalBully Agency",
    company_name: "RoyalBully Agency",
  });
  // The outbound test call of 2026-10-17, from the webhook and as a CSV row.
  const testCall = delivery("d1", callPayload({ call_id: 43335931 }), "2026-10-17T16:31:19Z");
  const testCallRow = callRow(43335931, { Company: "RoyalBully Agency" });

  it("makes the webhook's test call and its CSV row one Message holding both versions", () => {
    const routed = routeMessages({
      deliveries: [testCall],
      companies: [royalBully],
      imports: [storedImport("i1", "2026-10-19T12:00:00Z", "calls.csv")],
      importRows: [storedRow("i1", 2, testCallRow)],
    });

    const messages = routed.messagesFor(ROYAL);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.key).toBe("call:43335931");
    // The CSV row is newest and shown, but it has no direction or tracking number ID: those come
    // from the call's webhook version.
    expect(messages[0]!.direction).toBe("Outbound");
    expect(messages[0]!.trackingNumberId).toBe("222");
    expect(messages[0]!.fields).toContainEqual(["Tag", "All"]);
    expect(messages[0]!.origins).toEqual([
      {
        kind: "import",
        importId: "i1",
        fileName: "calls.csv",
        uploadedAt: new Date("2026-10-19T12:00:00Z"),
        line: 2,
      },
    ]);
    expect(messages[0]!.earlier.map((v) => v.origins)).toEqual([
      [{ kind: "webhook", deliveryId: "d1", receivedAt: new Date("2026-10-17T16:31:19Z") }],
    ]);
    expect(routed.unassigned.messages).toEqual([]);
  });

  it("shows the newest version, and keeps the others in the details, newest first", () => {
    const tagged = { ...testCallRow, Tag: "New Customer", Notes: "Called back" };
    const imports = [
      storedImport("i1", "2026-10-18T12:00:00Z", "first.csv"),
      storedImport("i2", "2026-10-19T12:00:00Z", "second.csv"),
    ];
    const importRows = [storedRow("i1", 2, testCallRow), storedRow("i2", 5, tagged)];

    const routed = routeMessages({
      deliveries: [testCall],
      companies: [royalBully],
      imports,
      importRows,
    });

    const message = routed.messagesFor(ROYAL)[0]!;
    expect(message.origins.map((o) => o.kind === "import" && o.fileName)).toEqual(["second.csv"]);
    expect(message.fields).toContainEqual(["Tag", "New Customer"]);
    expect(message.fields).toContainEqual(["Notes", "Called back"]);
    expect(message.earlier.map((v) => v.origins[0]!.kind)).toEqual(["import", "webhook"]);
    expect(message.earlier[0]!.fields).toContainEqual(["Tag", "All"]);

    // A delivery received after the newest upload is the newest version.
    const later = delivery("d2", callPayload({ call_id: 43335931 }), "2026-10-20T09:00:00Z");
    const after = routeMessages({
      deliveries: [testCall, later],
      companies: [royalBully],
      imports,
      importRows,
    });
    expect(after.messagesFor(ROYAL)[0]!.deliveryId).toBe("d2");
    expect(after.messagesFor(ROYAL)[0]!.earlier).toHaveLength(3);
  });

  it("collapses identical rows from several imports into one version naming each import", () => {
    const routed = routeMessages({
      deliveries: [],
      companies: [royalBully],
      imports: [
        storedImport("i1", "2026-10-18T12:00:00Z", "first.csv"),
        storedImport("i2", "2026-10-19T12:00:00Z", "second.csv"),
      ],
      importRows: [storedRow("i1", 2, testCallRow), storedRow("i2", 7, testCallRow)],
    });

    const message = routed.messagesFor(ROYAL)[0]!;
    expect(message.earlier).toEqual([]);
    expect(message.origins.map((o) => o.kind === "import" && [o.fileName, o.line])).toEqual([
      ["second.csv", 7],
      ["first.csv", 2],
    ]);
  });

  it("drops a removed import's calls, unless another import or the webhook has them", () => {
    const routed = routeMessages({
      deliveries: [testCall],
      companies: [royalBully],
      imports: [
        storedImport("removed", "2026-10-19T12:00:00Z", "edited.csv", "2026-10-19T13:00:00Z"),
        storedImport("live", "2026-10-18T12:00:00Z", "kept.csv"),
      ],
      importRows: [
        storedRow("removed", 2, testCallRow),
        storedRow("removed", 3, callRow(90000301, { Company: "RoyalBully Agency" })),
        storedRow("removed", 4, callRow(90000302, { Company: "RoyalBully Agency" })),
        storedRow("live", 2, callRow(90000302, { Company: "RoyalBully Agency" })),
      ],
    });

    const messages = routed.messagesFor(ROYAL);
    expect(messages.map((m) => m.key).sort()).toEqual(["call:43335931", "call:90000302"]);
    const kept = messages.find((m) => m.key === "call:90000302")!;
    expect(kept.origins.map((o) => o.kind === "import" && o.fileName)).toEqual(["kept.csv"]);
    const webhook = messages.find((m) => m.key === "call:43335931")!;
    expect(webhook.deliveryId).toBe("d1");
    expect(webhook.earlier).toEqual([]);
  });

  const wbRoofing = company("20", FLYING_COW, {
    campaign_name: "WB Roofing",
    company_name: "Flying Cow Roofing",
  });

  it("sends an imported call to its Client through its campaign name, naming the company", () => {
    const routed = routeMessages({
      deliveries: [],
      companies: [wbRoofing, royalBully],
      imports: [storedImport("i1", "2026-10-19T12:00:00Z")],
      importRows: [storedRow("i1", 2, callRow(90000101, { Company: "WB Roofing" }))],
    });

    expect(routed.messagesFor(FLYING_COW).map((m) => m.key)).toEqual(["call:90000101"]);
    expect(routed.messagesFor(FLYING_COW)[0]!.company.name).toBe("Flying Cow Roofing");
    expect(routed.messagesFor(ROYAL)).toEqual([]);
    expect(routed.unassigned.messages).toEqual([]);
  });

  it("keeps an imported call whose campaign name the table doesn't know in Unassigned, under that name", () => {
    const routed = routeMessages({
      deliveries: [],
      companies: [wbRoofing],
      imports: [storedImport("i1", "2026-10-19T12:00:00Z")],
      importRows: [storedRow("i1", 2, callRow(90000102, { Company: "Fresh Paint Spring" }))],
    });

    expect(routed.unassigned.messages.map((m) => [m.key, m.company.name])).toEqual([
      ["call:90000102", "Fresh Paint Spring"],
    ]);
    expect(routed.messagesFor(FLYING_COW)).toEqual([]);
    // Without a campaign ID it can't be linked from here, so the CallSling page doesn't list it.
    expect(routed.unknownCompanies).toEqual([]);
  });

  it("keeps an imported call in Unassigned when two campaigns share its name, rather than guess a Client", () => {
    const routed = routeMessages({
      deliveries: [],
      companies: [
        company("31", FLYING_COW, { campaign_name: "Main", company_name: "Flying Cow Roofing" }),
        company("32", ART, { campaign_name: "Main", company_name: "Art Electric & HVAC" }),
      ],
      imports: [storedImport("i1", "2026-10-19T12:00:00Z")],
      importRows: [storedRow("i1", 2, callRow(90000106, { Company: "Main" }))],
    });

    expect(routed.messagesFor(FLYING_COW)).toEqual([]);
    expect(routed.messagesFor(ART)).toEqual([]);
    expect(routed.unassigned.messages.map((m) => [m.key, m.company.name])).toEqual([
      ["call:90000106", "Main"],
    ]);
  });

  it("keeps a call the webhook placed with its Client when a newer CSV row has an ambiguous campaign name", () => {
    const placed = delivery(
      "d-main",
      callPayload({
        call_id: 90000107,
        company: { company_name: "Flying Cow Roofing", company_id: 501 },
        campaign: { campaign_name: "Main", campaign_id: 31 },
      }),
      "2026-10-17T16:31:19Z",
    );
    const routed = routeMessages({
      deliveries: [placed],
      companies: [
        company("31", FLYING_COW, { campaign_name: "Main", company_name: "Flying Cow Roofing" }),
        company("32", ART, { campaign_name: "Main", company_name: "Art Electric & HVAC" }),
      ],
      imports: [storedImport("i1", "2026-10-19T12:00:00Z")],
      importRows: [storedRow("i1", 2, callRow(90000107, { Company: "Main" }))],
    });

    const [message] = routed.messagesFor(FLYING_COW);
    expect(message?.key).toBe("call:90000107");
    // The CSV row is still the version shown; only the campaign comes from the webhook.
    expect(message?.origins.map((o) => o.kind)).toEqual(["import"]);
    expect(message?.campaign).toEqual({ id: "31", name: "Main" });
    expect(routed.unassigned.messages).toEqual([]);
    expect(routed.messagesFor(ART)).toEqual([]);
  });

  it("reads an imported row as a call: numbers in E.164, Central-ready time, status and length as given", () => {
    const row = callRow(90000103, {
      Company: "WB Roofing",
      "Caller Number": "1(555) 010-0377",
      "Tracking Number": "(555) 010-0801",
      "Call Status": "no-answer",
      Duration: "95",
      Source: "Google Organic",
    });
    const routed = routeMessages({
      deliveries: [],
      companies: [wbRoofing],
      imports: [storedImport("i1", "2026-10-19T12:00:00Z")],
      importRows: [storedRow("i1", 2, row, "2026-03-15T13:05:00Z")],
    });

    const message = routed.messagesFor(FLYING_COW)[0]!;
    expect(message).toMatchObject({
      channel: "call",
      direction: null,
      callerNumber: "+15550100377",
      trackingNumber: "+15550100801",
      trackingNumberId: null,
      status: "no-answer",
      durationSec: 95,
      recordingUrl: "https://callsling.com/recording-90000103",
      deliveryId: null,
    });
    expect(message.at.toISOString()).toBe("2026-03-15T13:05:00.000Z");
    expect(message.fields).toContainEqual(["Source", "Google Organic"]);
    expect(message.fields.map(([column]) => column)).toEqual([
      "Company",
      "Source",
      "Date & Time",
      "Caller Number",
      "Tracking Number",
      "Location",
      "Call Status",
      "Duration",
      "Tag",
      "Recording",
      "Notes",
    ]);
  });

  it("gives an imported call its tracking number as its Source, not the CSV's Source column", () => {
    const routed = routeMessages({
      deliveries: [],
      companies: [wbRoofing],
      numbers: [number(502, "AI Agent - FB", "+15550100999")],
      imports: [storedImport("i1", "2026-10-19T12:00:00Z")],
      importRows: [
        storedRow("i1", 2, callRow(90000104, { Company: "WB Roofing", Source: "Google GBP" })),
      ],
    });

    expect(routed.sourcesFor(FLYING_COW)).toEqual([
      { name: "+15550100801", labelled: false, count: 1 },
    ]);
  });

  it("finds an imported call's saved Source label through its tracking number, so one number is one Source", () => {
    // Two webhook calls on a number labelled "Google Organic", and an imported call on the same
    // number, which the CSV writes as (555) 010-0801 and whose own Source column says otherwise.
    const onNumber = (id: number) =>
      delivery(
        `d${id}`,
        callPayload({
          call_id: id,
          tracking_number_id: 501,
          tracking_phone_number: "+15550100801",
          campaign: { campaign_name: "WB Roofing", campaign_id: 20 },
        }),
      );
    const routed = routeMessages({
      deliveries: [onNumber(1), onNumber(2)],
      companies: [wbRoofing],
      numbers: [number(501, "Google Organic", "+15550100801")],
      imports: [storedImport("i1", "2026-10-19T12:00:00Z")],
      importRows: [
        storedRow("i1", 2, callRow(90000105, { Company: "WB Roofing", Source: "Google GBP" })),
      ],
    });

    expect(routed.sourcesFor(FLYING_COW)).toEqual([
      { name: "Google Organic", labelled: true, count: 3 },
    ]);
    expect(routed.messagesFor(FLYING_COW, "Google Organic")).toHaveLength(3);
  });

  it("gives an imported call shown over its webhook version that version's Source label", () => {
    const routed = routeMessages({
      deliveries: [testCall],
      companies: [royalBully],
      // The webhook's tracking number ID is 222; the CSV's number differs, so only the ID finds it.
      numbers: [number(222, "Outbound tests", "+15550000002")],
      imports: [storedImport("i1", "2026-10-19T12:00:00Z")],
      importRows: [storedRow("i1", 2, testCallRow)],
    });

    expect(routed.sourcesFor(ROYAL).map((s) => s.name)).toEqual(["Outbound tests"]);
  });
});
