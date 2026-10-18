import { describe, expect, it } from "vitest";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import { routeMessages } from "@/lib/routing";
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

const keys = (messages: { deliveryId: string }[]) => messages.map((m) => m.deliveryId);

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
        messageCount: 2,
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
        messageCount: 1,
      },
      {
        trackingNumberId: "503",
        phoneNumber: "+1555019503",
        source: null,
        campaignId: "40",
        campaignName: "CallSling campaign 40",
        companyName: "CallSling company 40",
        messageCount: 1,
      },
      {
        trackingNumberId: "501",
        phoneNumber: "+15550190009",
        source: null,
        campaignId: "20",
        campaignName: "WB",
        companyName: "Flying Cow Roofing",
        messageCount: 2,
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
