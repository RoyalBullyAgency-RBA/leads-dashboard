import { describe, expect, it } from "vitest";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import { clientLeads } from "@/lib/leads";
import { routeMessages } from "@/lib/routing";
import type { Message } from "@/lib/messages";
import {
  apiCallPayload,
  apiRow,
  apiTextPayload,
  callPayload,
  delivery,
} from "./fixtures/deliveries";

const FLYING_COW = "client-flying-cow";
const ART = "client-art";

// Keyed by CallSling company ID (#67). A company's campaign is only a label.
function company(
  companyId: string,
  clientId: string | null,
  names: Partial<CallSlingCompany> = {},
): CallSlingCompany {
  return {
    company_id: companyId,
    company_name: `Company ${companyId}`,
    campaign_id: `${Number(companyId) + 1000}`,
    campaign_name: `Campaign ${companyId}`,
    client_id: clientId,
    ...names,
  };
}

function call(
  id: number,
  companyId: number,
  campaignId = companyId + 1000,
  extra: Record<string, unknown> = {},
) {
  return delivery(
    `d${id}`,
    callPayload(
      {
        call_id: id,
        company: { company_name: `CallSling company ${companyId}`, company_id: companyId },
        campaign: { campaign_name: `CallSling campaign ${campaignId}`, campaign_id: campaignId },
        ...extra,
      },
      1792254678 - id * 60,
    ),
  );
}

const keys = (messages: Message[]) => messages.map((m) => m.shown.recordId);

describe("routeMessages", () => {
  it("sends a linked company's Messages to its Client", () => {
    const routed = routeMessages({
      deliveries: [call(1, 20), call(2, 30)],
      companies: [company("20", FLYING_COW), company("30", ART)],
    });

    expect(keys(routed.messagesFor(FLYING_COW))).toEqual(["d1"]);
    expect(keys(routed.messagesFor(ART))).toEqual(["d2"]);
  });

  it("routes a call by its company, whatever its campaign", () => {
    // API calls name no campaign, and a company's campaign can change in CallSling (#67).
    const routed = routeMessages({
      deliveries: [call(1, 20, 900), call(2, 20, 901)],
      companies: [company("20", FLYING_COW, { campaign_id: null, campaign_name: null })],
    });

    expect(keys(routed.messagesFor(FLYING_COW))).toEqual(["d1", "d2"]);
    expect(routed.unknownCompanies).toEqual([]);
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
        call(6, 77, 40),
      ],
      companies: [company("20", FLYING_COW)],
    });

    expect(routed.unknownCompanies).toEqual([
      {
        companyId: "77",
        companyName: "Renamed in CallSling",
        campaignId: "40",
        campaignName: "New campaign",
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

    expect(before.unknownCompanies.map((c) => c.companyId)).toEqual(["40"]);
    expect(after.unknownCompanies).toEqual([]);
    expect(keys(after.messagesFor(ART))).toEqual(["d1"]);
    expect(after.unassigned.messages).toEqual([]);
  });
});

// A call to one tracking number, for the Source tests.
function callTo(id: number, companyId: number, numberId: number, phone = `+1555019${numberId}`) {
  const campaignId = companyId + 1000;
  return delivery(
    `d${id}`,
    callPayload(
      {
        call_id: id,
        tracking_number_id: numberId,
        tracking_phone_number: phone,
        company: { company_name: `CallSling company ${companyId}`, company_id: companyId },
        campaign: { campaign_name: `CallSling campaign ${campaignId}`, campaign_id: campaignId },
      },
      1792254678 - id * 60,
    ),
  );
}

function number(id: number, source: string | null, phone = `+1555019${id}`): CallSlingNumber {
  return { tracking_number_id: String(id), phone_number: phone, company_id: null, source };
}

describe("Leads of a person who reaches two Clients", () => {
  it("makes the same person reaching two Clients two Leads", () => {
    const person = "+15550000001";
    const fromPerson = { direction: "Incoming", caller_phone_number: person };
    const routed = routeMessages({
      deliveries: [call(1, 20, 1020, fromPerson), call(2, 30, 1030, fromPerson)],
      companies: [company("20", FLYING_COW), company("30", ART)],
    });
    const leadsOf = (clientId: string) =>
      clientLeads({
        messages: routed.messagesFor(clientId),
        sourceOf: routed.sourceOf,
        isOurs: routed.isOurs,
        now: new Date("2026-10-18T12:00:00Z"),
      }).leads.map((lead) => [lead.phoneNumber, keys(lead.messages)]);

    expect(leadsOf(FLYING_COW)).toEqual([[person, ["d1"]]]);
    expect(leadsOf(ART)).toEqual([[person, ["d2"]]]);
  });
});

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
        // Company 40 isn't in the table, and isn't linked: its number is listed all the same.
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
        companyId: "30",
        companyName: "Anderson Plumbing",
        campaignId: "1030",
        campaignName: "Anderson",
        callCount: 1,
      },
      {
        trackingNumberId: "503",
        phoneNumber: "+1555019503",
        source: null,
        companyId: "40",
        companyName: "CallSling company 40",
        campaignId: "1040",
        campaignName: "CallSling campaign 1040",
        callCount: 1,
      },
      {
        trackingNumberId: "501",
        phoneNumber: "+15550190009",
        source: null,
        companyId: "20",
        companyName: "Flying Cow Roofing",
        campaignId: "1020",
        campaignName: "WB",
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
        companyId: "77",
        companyName: "Only in an unread delivery",
        campaignId: "40",
        campaignName: "Unread campaign",
        callCount: 1,
      },
    ]);
    expect(routed.numbers.map((n) => [n.trackingNumberId, n.companyId, n.callCount])).toEqual([
      ["501", "20", 1],
      ["503", "77", 1],
    ]);
  });

  it("finds a company and a number named only in an earlier delivery of a call, and shows the call once", () => {
    // Call 5 was sent three times. The first delivery named company 40 and number 503; the two
    // later ones, the newest of which is shown, name company 20 and number 501.
    const sent = (id: string, receivedAt: string, companyId: number, numberId: number) =>
      delivery(
        id,
        callPayload({
          call_id: 5,
          tracking_number_id: numberId,
          tracking_phone_number: `+1555019${numberId}`,
          company: { company_name: `CallSling company ${companyId}`, company_id: companyId },
          campaign: {
            campaign_name: `CallSling campaign ${companyId + 1000}`,
            campaign_id: companyId + 1000,
          },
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
    expect(routed.unknownCompanies.map((c) => [c.companyId, c.companyName, c.callCount])).toEqual([
      ["40", "CallSling company 40", 1],
    ]);
    expect(routed.numbers.map((n) => [n.trackingNumberId, n.companyId, n.callCount])).toEqual([
      ["503", "40", 1],
      ["501", "20", 1],
    ]);
  });
});

describe("routeMessages with API calls (#68)", () => {
  // An API call names only its tracking number; the number's company finds the Client.
  const apiCall = (id: number, numberId: number) =>
    apiRow(
      `a${id}`,
      "call",
      apiCallPayload({
        call_id: id,
        tracking_number_id: numberId,
        tracking_phone_number: `+1555019${numberId}`,
      }),
    );
  const numberOf = (id: number, companyId: string | null): CallSlingNumber => ({
    tracking_number_id: String(id),
    phone_number: `+1555019${id}`,
    company_id: companyId,
    source: null,
  });

  it("sends an API call to its Client through its tracking number's company", () => {
    const routed = routeMessages({
      deliveries: [],
      apiRows: [apiCall(1, 601)],
      companies: [company("20", FLYING_COW)],
      numbers: [numberOf(601, "20")],
    });

    expect(keys(routed.messagesFor(FLYING_COW))).toEqual(["a1"]);
    expect(routed.messagesFor(FLYING_COW)[0]!.company).toEqual({ id: "20", name: "Company 20" });
    expect(routed.unassigned.messages).toEqual([]);
  });

  it("leaves an API call on an Inactive number, or an unlinked company's, in Unassigned", () => {
    const routed = routeMessages({
      deliveries: [],
      // 602 is Inactive: CallSling names no company for it. 603's company is linked to no Client.
      apiRows: [apiCall(1, 602), apiCall(2, 603), apiCall(3, 604)],
      companies: [company("20", FLYING_COW), company("30", null)],
      numbers: [numberOf(602, null), numberOf(603, "30")],
    });

    expect(routed.messagesFor(FLYING_COW)).toEqual([]);
    expect(keys(routed.unassigned.messages).sort()).toEqual(["a1", "a2", "a3"]);
  });

  it("keeps routing a call the webhook delivered by the webhook's company", () => {
    const routed = routeMessages({
      deliveries: [call(1, 20)],
      apiRows: [apiCall(1, 601)],
      companies: [company("20", FLYING_COW), company("30", ART)],
      // The number says 30, but the delivery names 20, as it always has.
      numbers: [numberOf(601, "30")],
    });

    expect(keys(routed.messagesFor(FLYING_COW))).toEqual(["a1"]);
    expect(routed.messagesFor(ART)).toEqual([]);
  });

  it("lists a number only the API's calls name, under its company", () => {
    const routed = routeMessages({
      deliveries: [],
      apiRows: [apiCall(1, 601), apiCall(2, 601)],
      companies: [company("20", FLYING_COW)],
      numbers: [numberOf(601, "20")],
    });

    expect(routed.numbers.map((n) => [n.trackingNumberId, n.companyId, n.callCount])).toEqual([
      ["601", "20", 2],
    ]);
    expect(routed.unknownCompanies).toEqual([]);
  });

  describe("texts (#70)", () => {
    const apiText = (id: number, numberId: number, companyId = "0") =>
      apiRow(
        `t${id}`,
        "text",
        apiTextPayload({
          text_id: id,
          tracking_number_id: numberId,
          tracking_phone_number: `+1555019${numberId}`,
          company_id: companyId,
        }),
      );

    it("sends a text to its Client through its tracking number's company, or the company it names", () => {
      const routed = routeMessages({
        deliveries: [],
        apiRows: [apiText(1, 601), apiText(2, 605, "20"), apiText(3, 605, "0")],
        companies: [company("20", FLYING_COW, { company_name: "Flying Cow Roofing" })],
        numbers: [numberOf(601, "20")],
      });

      expect(keys(routed.messagesFor(FLYING_COW)).sort()).toEqual(["t1", "t2"]);
      expect(routed.messagesFor(FLYING_COW)[0]!.company).toEqual({
        id: "20",
        name: "Flying Cow Roofing",
      });
      expect(keys(routed.unassigned.messages)).toEqual(["t3"]);
    });

    it("doesn't count texts as calls on the CallSling page", () => {
      const routed = routeMessages({
        deliveries: [],
        apiRows: [apiCall(1, 601), apiText(2, 601), apiText(3, 606, "77")],
        companies: [company("20", FLYING_COW)],
        numbers: [numberOf(601, "20")],
      });

      expect(routed.numbers.map((n) => [n.trackingNumberId, n.callCount])).toEqual([["601", 1]]);
      expect(routed.unknownCompanies).toEqual([]);
    });
  });
});

describe("our tracking numbers (#174)", () => {
  it("knows a number from the numbers table, a delivery or CallSling's list, in any spelling", () => {
    const routed = routeMessages({
      deliveries: [call(1, 20)],
      apiRows: [
        apiRow("tn", "tracking_number", {
          tracking_number_id: 333,
          tracking_phone_number: "+15550000003",
          company_id: "20",
          campaign_id: "0",
        }),
      ],
      companies: [company("20", FLYING_COW)],
      numbers: [
        { tracking_number_id: "444", phone_number: "+15550000004", company_id: null, source: null },
      ],
    });

    // The delivery's tracking number, CallSling's list and the table.
    expect(routed.isOurs("+15550000002")).toBe(true);
    expect(routed.isOurs("5550000003")).toBe(true);
    expect(routed.isOurs("+1 (555) 000-0004")).toBe(true);
    // The caller.
    expect(routed.isOurs("+15550000001")).toBe(false);
  });
});

// Review 1 of #181, F2: an outbound call may name the person as its tracking number and our number
// as its caller. Discovery must not take the person's number for ours.
describe("our tracking numbers on an outbound call that names the person as its tracking number", () => {
  const N = "+15550000010";
  const A = "+15550000020";
  const T = 777;
  const at = 1792254678;
  const missed = delivery(
    "in",
    callPayload(
      {
        call_id: 1,
        direction: "Incoming",
        call_status: "no-answer",
        caller_phone_number: A,
        tracking_phone_number: N,
        tracking_number_id: T,
      },
      at - 600,
    ),
  );
  const reply = delivery(
    "out",
    callPayload(
      {
        call_id: 2,
        direction: "Outbound",
        call_status: "completed",
        call_duration: 60,
        caller_phone_number: N,
        tracking_phone_number: A,
        tracking_number_id: T,
      },
      at,
    ),
  );
  const companies = [company("1", FLYING_COW)];
  const leadsOf = (routed: ReturnType<typeof routeMessages>) =>
    clientLeads({
      messages: routed.messagesFor(FLYING_COW),
      sourceOf: routed.sourceOf,
      isOurs: routed.isOurs,
      now: new Date((at + 3600) * 1000),
    });

  it("files the reply under the person when the numbers table names our number", () => {
    const routed = routeMessages({
      deliveries: [reply, missed],
      companies,
      numbers: [{ tracking_number_id: `${T}`, phone_number: N, company_id: "1", source: null }],
    });

    expect(routed.isOurs(A)).toBe(false);
    const view = leadsOf(routed);
    expect(view.leads.map((l) => [l.phoneNumber, l.state, l.messages.length])).toEqual([
      [A, "reached", 2],
    ]);
    expect(routed.numbers.map((n) => n.phoneNumber)).toEqual([N]);
  });

  it("files the reply under the person when only an inbound call names our number", () => {
    const routed = routeMessages({ deliveries: [reply, missed], companies });

    expect(routed.isOurs(A)).toBe(false);
    expect(leadsOf(routed).leads.map((l) => [l.phoneNumber, l.state])).toEqual([[A, "reached"]]);
    expect(routed.numbers.map((n) => n.phoneNumber)).toEqual([N]);
  });

  it("names an unlabelled reply's Source by our number, not the person's", () => {
    const routed = routeMessages({ deliveries: [reply, missed], companies });

    expect(routed.messagesFor(FLYING_COW).map(routed.sourceOf)).toEqual([N, N]);
    expect(routed.sourcesFor(FLYING_COW)).toEqual([{ name: N, labelled: false, count: 2 }]);
    expect(keys(routed.messagesFor(FLYING_COW, N))).toEqual(["out", "in"]);
  });

  it("files the reply under the person when CallSling's list names our number", () => {
    const routed = routeMessages({
      deliveries: [reply],
      apiRows: [
        apiRow("tn", "tracking_number", {
          tracking_number_id: T,
          tracking_phone_number: N,
          company_id: "1",
          campaign_id: "0",
        }),
      ],
      companies,
    });

    expect(routed.isOurs(A)).toBe(false);
    expect(leadsOf(routed).leads.map((l) => l.phoneNumber)).toEqual([A]);
  });
});
