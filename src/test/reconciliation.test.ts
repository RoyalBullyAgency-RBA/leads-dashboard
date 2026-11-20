import { describe, expect, it } from "vitest";
import { clientLeads, everyLead } from "@/lib/leads";
import { routeMessages } from "@/lib/routing";
import type { CallSlingCompany } from "@/lib/clients";
import { callPayload, delivery } from "./fixtures/deliveries";
import type { Message } from "@/lib/messages";
import type { Job, JobPhone } from "@/lib/jobs";
import { phoneMatchDigits } from "@/lib/phone-match";
import { reconcile } from "@/lib/reconciliation";

// Made-up rows only.
const NOW = new Date("2026-10-20T17:00:00Z");
let nextId = 1;

function message(
  caller: string,
  at: string,
  tracking = "+15550000900",
  channel: Message["channel"] = "call",
): Message {
  const key = `${channel}:${nextId++}`;
  return {
    key,
    channel,
    direction: null,
    callerNumber: caller,
    trackingNumber: tracking,
    trackingNumberId: null,
    at: new Date(at),
    status: "completed",
    durationSec: 60,
    recordingUrl: null,
    body: null,
    company: null,
    campaign: null,
    shown: { recordId: key, feed: "sync", at: new Date(at), fields: [] },
    others: [],
  };
}

const SOURCES: Record<string, string> = {
  "+15550000900": "Google Ads",
  "+15550000901": "Google Business Profile",
  "+15550000902": "Google Maps",
};
const sourceOf = (m: Message) => SOURCES[m.trackingNumber ?? ""] ?? "None";
const isOurs = (n: string) => n in SOURCES;
const leadsOf = (messages: Message[]) => everyLead({ messages, sourceOf, isOurs, now: NOW });

function phone(kind: JobPhone["kind"], given: string): JobPhone {
  return { kind, given, tenDigits: phoneMatchDigits(given) };
}

function job(id: string, fields: Partial<Job> = {}): Job {
  const createdAt = fields.createdAt ?? new Date("2026-10-10T17:00:00Z");
  return {
    jobsCrm: "Housecall Pro",
    crmJobId: id,
    crmCustomerId: `cus_${id}`,
    customerName: null,
    phones: [],
    email: null,
    address: null,
    createdAt,
    createdDay: createdAt.toISOString().slice(0, 10),
    scheduledAt: null,
    status: "scheduled",
    amountCents: 10_000,
    owedCents: 0,
    readAt: NOW,
    source: "file",
    sourceName: "test",
    ...fields,
  };
}

describe("reconcile", () => {
  it("matches a Job to a Lead by its home number, saying which phone, call and tracking number", () => {
    const leads = leadsOf([
      message("+15550000101", "2026-10-05T15:00:00Z"),
      message("+15550000101", "2026-10-08T15:00:00Z"),
    ]);
    const result = reconcile({
      leads,
      jobs: [
        job("j1", { phones: [phone("mobile", "555-000-0199"), phone("home", "(555) 000-0101")] }),
      ],
    });
    expect(result.matched).toHaveLength(1);
    const [match] = result.matched;
    expect(match!.leads.map((l) => l.key)).toEqual(["+15550000101"]);
    expect(match!.label).toBeNull();
    expect(match!.reason).toBe("Home phone (555) 000-0101 first called Oct 5 on (555) 000-0900");
    expect(match!.flags).toEqual({ createdBeforeFirstMessage: false, alreadyCustomer: false });
  });

  it("reads a caller's number with or without the leading 1 as the Job's ten digits", () => {
    const result = reconcile({
      leads: leadsOf([message("15550000101", "2026-10-05T15:00:00Z")]),
      jobs: [job("j1", { phones: [phone("mobile", "5550000101")] })],
    });
    expect(result.matched).toHaveLength(1);
  });

  it("reads a caller's number after a 001 dialing prefix as its last ten digits", () => {
    const result = reconcile({
      leads: leadsOf([
        message("0015550000101", "2026-10-05T15:00:00Z"),
        message("00 1 555 000 0102", "2026-10-05T16:00:00Z"),
      ]),
      jobs: [
        job("j1", { phones: [phone("mobile", "5550000101")] }),
        job("j2", { phones: [phone("home", "(555) 000-0102")] }),
      ],
    });
    expect(result.matched.map((m) => m.job.crmJobId)).toEqual(["j1", "j2"]);
    expect(result.own).toEqual([]);
  });

  it("counts a caller written two ways as one Lead for a Job", () => {
    // The Leads module reads a number with phoneMatchDigits, so these are one Lead.
    const leads = leadsOf([
      message("5550000101", "2026-10-07T15:00:00Z"),
      message("+15550000101", "2026-10-05T15:00:00Z"),
    ]);
    expect(leads.map((l) => [l.key, l.messages.length])).toEqual([["+15550000101", 2]]);
    const result = reconcile({
      leads,
      jobs: [job("j1", { phones: [phone("mobile", "5550000101")] })],
    });
    const [match] = result.matched;
    expect(match!.label).toBeNull();
    expect(match!.reason).toBe("Mobile phone (555) 000-0101 first called Oct 5 on (555) 000-0900");
    expect(match!.firstMessageAt).toEqual(new Date("2026-10-05T15:00:00Z"));
    expect(result.leadsWithNoJob).toEqual([]);
  });

  it("labels a Job by its distinct people when one of them is written two ways", () => {
    const leads = leadsOf([
      message("+15550000101", "2026-10-09T15:00:00Z"),
      message("5550000101", "2026-10-04T15:00:00Z"),
      message("+15550000102", "2026-10-03T15:00:00Z"),
    ]);
    const result = reconcile({
      leads,
      jobs: [
        job("j1", {
          phones: [
            phone("mobile", "5550000101"),
            phone("home", "+1 555 000 0101"),
            phone("work", "5550000102"),
          ],
        }),
      ],
    });
    const [match] = result.matched;
    expect(match!.label).toBe("matches 2 Leads: (555) 000-0102, (555) 000-0101");
    expect(match!.reason.split("; ")).toHaveLength(2);
    expect(result.totals.overall.jobs).toBe(1);
  });

  it("matches a Lead whose only Message is a routed webhook call with no tracking number or ID", () => {
    // A call with no direction is inbound (src/lib/messages.ts, directionOf): the person called a
    // number Royal Bully owns, routed by the linked company when the payload names no number.
    const webhook: Message = {
      ...message("+15550000101", "2026-10-05T15:00:00Z", ""),
      trackingNumber: null,
      trackingNumberId: null,
      company: { id: "cs_company_1", name: "Made-up company" },
      shown: { recordId: "w1", feed: "webhook", at: new Date("2026-10-05T15:00:00Z"), fields: [] },
    };
    const result = reconcile({
      leads: leadsOf([webhook]),
      jobs: [job("j1", { phones: [phone("mobile", "5550000101")], amountCents: 40_000 })],
    });
    expect(result.matched.map((m) => m.reason)).toEqual([
      "Mobile phone (555) 000-0101 first called Oct 5",
    ]);
    expect(result.totals.overall.amountCents).toBe(40_000);
  });

  // #224, amended 2026-11-20 (replacing review 2 of #243's F3): someone the Client only called or
  // texted out to from a Royal Bully number is a Lead, and their Job is ours, labelled. CallSling
  // delivers `user.call` for a call started in its app too, routed to the Client by company, naming
  // our number as the caller and the person as the tracking number.
  describe("a person the Client only called or texted out to", () => {
    const CLIENT = "client-made-up";
    const companies: CallSlingCompany[] = [
      {
        company_id: "1",
        company_name: "Made-up company",
        campaign_id: "10",
        campaign_name: "Made-up campaign",
        client_id: CLIENT,
      },
    ];
    const at = Date.parse("2026-10-05T15:00:00Z") / 1000;
    const callOf = (id: number, fields: Record<string, unknown>, seconds = at) =>
      delivery(
        `d${id}`,
        callPayload(
          {
            call_id: id,
            company: { company_name: "Made-up company", company_id: 1 },
            campaign: { campaign_name: "Made-up campaign", campaign_id: 10 },
            ...fields,
          },
          seconds,
        ),
      );
    const reconciled = (deliveries: ReturnType<typeof delivery>[]) => {
      const routed = routeMessages({ deliveries, companies });
      const leads = everyLead({
        messages: routed.messagesFor(CLIENT),
        sourceOf: routed.sourceOf,
        isOurs: routed.isOurs,
        now: NOW,
      });
      return reconcile({
        leads,
        jobs: [job("j1", { phones: [phone("mobile", "5550000101")], amountCents: 40_000 })],
      });
    };
    const OURS = "+15550000900";
    const PERSON = "+15550000101";

    // With one number missing nobody can be told apart (src/lib/leads.ts, numberOf), so there is no
    // person to match.
    it("makes no Match from an outbound call with no tracking fields", () => {
      const result = reconciled([
        callOf(1, {
          direction: "Outbound",
          caller_phone_number: PERSON,
          tracking_phone_number: null,
          tracking_number_id: null,
        }),
      ]);
      expect(result.totals.overall).toEqual({ jobs: 0, amountCents: 0, owedCents: 0 });
    });

    it("matches them from the Client's call, saying the Client called them from our number", () => {
      const result = reconciled([
        callOf(1, {
          direction: "Outbound",
          caller_phone_number: OURS,
          tracking_phone_number: PERSON,
          tracking_number_id: 222,
        }),
        callOf(3, {
          direction: "Incoming",
          caller_phone_number: "+15550000199",
          tracking_phone_number: OURS,
          tracking_number_id: 222,
        }),
      ]);
      expect(result.totals.overall).toEqual({ jobs: 1, amountCents: 40_000, owedCents: 0 });
      expect(result.own).toEqual([]);
      expect(result.matched.map((m) => [m.reason, m.firstMessageAt])).toEqual([
        [
          "Mobile phone (555) 000-0101: the Client called them from (555) 000-0900 on Oct 5",
          new Date(at * 1000),
        ],
      ]);
    });

    it("takes the person's inbound call as first contact once they called in, after the Client's", () => {
      const result = reconciled([
        callOf(
          1,
          {
            direction: "Outbound",
            caller_phone_number: OURS,
            tracking_phone_number: PERSON,
            tracking_number_id: 222,
          },
          at - 86_400,
        ),
        callOf(2, {
          direction: "Incoming",
          caller_phone_number: PERSON,
          tracking_phone_number: OURS,
          tracking_number_id: 222,
        }),
      ]);
      expect(result.totals.overall.jobs).toBe(1);
      expect(result.totals.overall.amountCents).toBe(40_000);
      expect(result.matched.map((m) => [m.reason, m.firstMessageAt])).toEqual([
        ["Mobile phone (555) 000-0101 first called Oct 5 on (555) 000-0900", new Date(at * 1000)],
      ]);
    });
  });

  // Review 4 of #243, F9: a Lead is one person, their number read once with phoneMatchDigits, so
  // the Client's callback with the number written another way joins the person's own Lead and its
  // Source stays their first call's (#224, amended 2026-11-20, point 2), on the Leads page and here.
  describe("one person whose number CallSling writes two ways", () => {
    const CLIENT = "client-made-up";
    const companies: CallSlingCompany[] = [
      {
        company_id: "1",
        company_name: "Made-up company",
        campaign_id: "10",
        campaign_name: "Made-up campaign",
        client_id: CLIENT,
      },
    ];
    const ADS = "+15550000900";
    const MAPS = "+15550000902";
    const numbers = [
      { tracking_number_id: "222", phone_number: ADS, company_id: "1", source: "Google Ads" },
      { tracking_number_id: "333", phone_number: MAPS, company_id: "1", source: "Google Maps" },
    ];
    const at = Date.parse("2026-10-05T15:00:00Z") / 1000;
    const callOf = (id: number, fields: Record<string, unknown>, seconds: number) =>
      delivery(
        `d${id}`,
        callPayload(
          {
            call_id: id,
            company: { company_name: "Made-up company", company_id: 1 },
            campaign: { campaign_name: "Made-up campaign", campaign_id: 10 },
            ...fields,
          },
          seconds,
        ),
      );
    const routed = (deliveries: ReturnType<typeof delivery>[]) => {
      const r = routeMessages({ deliveries, companies, numbers });
      const args = { messages: r.messagesFor(CLIENT), sourceOf: r.sourceOf, isOurs: r.isOurs };
      return {
        leads: everyLead({ ...args, now: NOW }),
        page: (source?: string) => clientLeads({ ...args, now: NOW, source }),
      };
    };
    // Sol's case: the person calls the Ads number written +1; the Client calls back from the Maps
    // number and the webhook writes the person's number as ten digits.
    const adsThenMapsCallback = () =>
      routed([
        callOf(
          1,
          {
            direction: "Incoming",
            caller_phone_number: "+15550000101",
            tracking_phone_number: ADS,
            tracking_number_id: 222,
          },
          at,
        ),
        callOf(
          2,
          {
            direction: "Outbound",
            caller_phone_number: MAPS,
            tracking_phone_number: "5550000101",
            tracking_number_id: 333,
          },
          at + 86_400,
        ),
      ]);
    const theJob = [job("j1", { phones: [phone("mobile", "5550000101")], amountCents: 40_000 })];

    it("makes one Lead, Source Ads, on the Leads page and its Source picker", () => {
      const { leads, page } = adsThenMapsCallback();
      expect(leads.map((l) => [l.source, l.messages.length])).toEqual([["Google Ads", 2]]);
      expect(page().bySource.map((s) => [s.source, s.people])).toEqual([["Google Ads", 1]]);
      expect(page("Google Maps").leads).toEqual([]);
      expect(page("Google Ads").headline.people).toBe(1);
    });

    it("links the callback in Activity to the person's one Lead", () => {
      const view = adsThenMapsCallback().page();
      const keys = view.activity.flatMap((d) => d.items.map((i) => i.leadKey));
      expect(keys).toEqual([view.leads[0]!.key, view.leads[0]!.key]);
      expect(view.byKey.get(keys[0]!)).toBe(view.leads[0]);
    });

    it("keeps the Job in Ads, and lists the person once under Ads with no Job otherwise", () => {
      const { leads } = adsThenMapsCallback();
      expect(reconcile({ leads, jobs: theJob, source: "Google Ads" }).totals.overall).toEqual({
        jobs: 1,
        amountCents: 40_000,
        owedCents: 0,
      });
      expect(reconcile({ leads, jobs: theJob, source: "Google Maps" }).totals.overall.jobs).toBe(0);
      expect(reconcile({ leads, jobs: [], source: "Google Maps" }).leadsWithNoJob).toEqual([]);
      expect(
        reconcile({ leads, jobs: [], source: "Google Ads" }).leadsWithNoJob.map((l) => l.source),
      ).toEqual(["Google Ads"]);
      expect(reconcile({ leads, jobs: theJob }).matched[0]!.leads).toHaveLength(1);
    });

    it("counts two inbound calls, written +1 and as eleven digits, as one person", () => {
      const { page } = routed([
        callOf(
          1,
          {
            direction: "Incoming",
            caller_phone_number: "+15550000101",
            tracking_phone_number: ADS,
            tracking_number_id: 222,
          },
          at,
        ),
        callOf(
          2,
          {
            direction: "Incoming",
            caller_phone_number: "15550000101",
            tracking_phone_number: MAPS,
            tracking_number_id: 333,
          },
          at + 86_400,
        ),
      ]);
      expect(page().headline.people).toBe(1);
      expect(page().leads.map((l) => [l.source, l.sentence])).toEqual([
        ["Google Ads", expect.stringMatching(/^Called 2 times/)],
      ]);
    });

    it("finds an outbound call's person when our number is written with a 001 prefix", () => {
      const { leads } = routed([
        callOf(
          1,
          {
            direction: "Outbound",
            caller_phone_number: "0015550000900",
            tracking_phone_number: "+15550000101",
            tracking_number_id: 222,
          },
          at,
        ),
      ]);
      expect(leads.map((l) => l.phoneNumber)).toEqual(["+15550000101"]);
    });
  });

  const CLIENT_CALL = { direction: "Outbound" } as const;
  // A Message the Client sent from one of our numbers: the person's number is the other one.
  function fromClient(
    person: string,
    at: string,
    ours: string,
    channel: Message["channel"] = "call",
  ) {
    return { ...message(ours, at, person, channel), ...CLIENT_CALL };
  }

  it("labels a Job of someone only the Client texted, and flags it from that text", () => {
    const result = reconcile({
      leads: leadsOf([fromClient("+15550000101", "2026-10-05T15:00:00Z", "+15550000902", "text")]),
      jobs: [
        job("j1", {
          phones: [phone("home", "5550000101")],
          createdAt: new Date("2026-10-01T17:00:00Z"),
        }),
      ],
    });
    expect(result.matched.map((m) => [m.reason, m.flags.createdBeforeFirstMessage])).toEqual([
      ["Home phone (555) 000-0101: the Client texted them from (555) 000-0902 on Oct 5", true],
    ]);
  });

  // Review 3 of #243, F6: a Lead's Source is its first Message's (#224, amended 2026-11-20), so the
  // Client's callback on another tracking number doesn't move the Job's Source.
  it("keeps a Job in its person's first call's Source when the Client called back on another", () => {
    const leads = leadsOf([
      message("+15550000101", "2026-10-05T15:00:00Z", "+15550000900"),
      fromClient("+15550000101", "2026-10-06T15:00:00Z", "+15550000902"),
    ]);
    const jobs = [job("j1", { phones: [phone("mobile", "5550000101")], amountCents: 40_000 })];
    expect(reconcile({ leads, jobs, source: "Google Ads" }).totals.overall.amountCents).toBe(
      40_000,
    );
    expect(reconcile({ leads, jobs, source: "Google Maps" }).totals.overall.jobs).toBe(0);
  });

  it("takes a person's Source from their own first call, not the Client's earlier one", () => {
    const leads = leadsOf([
      fromClient("+15550000101", "2026-10-04T15:00:00Z", "+15550000902"),
      message("+15550000101", "2026-10-05T15:00:00Z", "+15550000900"),
    ]);
    const jobs = [job("j1", { phones: [phone("mobile", "5550000101")] })];
    expect(reconcile({ leads, jobs, source: "Google Ads" }).totals.overall.jobs).toBe(1);
    expect(reconcile({ leads, jobs, source: "Google Maps" }).totals.overall.jobs).toBe(0);
  });

  it("takes a person written two ways's Source from their own first call, not the Client's earlier one", () => {
    const leads = leadsOf([
      // The Client's call, earlier, to the number written as ten digits: the same person's Lead.
      fromClient("5550000101", "2026-10-04T15:00:00Z", "+15550000902"),
      message("+15550000101", "2026-10-05T15:00:00Z", "+15550000900"),
    ]);
    expect(leads.map((l) => l.source)).toEqual(["Google Ads"]);
    const jobs = [job("j1", { phones: [phone("mobile", "5550000101")] })];
    const ads = reconcile({ leads, jobs, source: "Google Ads" });
    expect(ads.matched.map((m) => m.reason)).toEqual([
      "Mobile phone (555) 000-0101 first called Oct 5 on (555) 000-0900",
    ]);
    expect(reconcile({ leads, jobs, source: "Google Maps" }).totals.overall.jobs).toBe(0);
  });

  // Review 3 of #243, F7, declined: someone only the Client called is a Lead (#224, amended
  // 2026-11-20), so their Job is ours, and with no Job they are a Lead with no Job.
  it("lists someone only the Client called under Leads with no Job, and matches them otherwise", () => {
    const leads = leadsOf([
      fromClient("+15550000101", "2026-10-05T15:00:00Z", "+15550000900"),
      fromClient("+15550000102", "2026-10-05T15:00:00Z", "+15550000900"),
    ]);
    const result = reconcile({
      leads,
      jobs: [job("j1", { phones: [phone("mobile", "5550000102")] })],
    });
    expect(result.own).toEqual([]);
    expect(result.matched.map((m) => m.job.crmJobId)).toEqual(["j1"]);
    expect(result.leadsWithNoJob.map((l) => l.key)).toEqual(["+15550000101"]);
  });

  it("flags a Job created before the first call, and still counts it", () => {
    const result = reconcile({
      leads: leadsOf([message("+15550000101", "2026-10-05T15:00:00Z")]),
      jobs: [
        job("j1", {
          phones: [phone("mobile", "5550000101")],
          createdAt: new Date("2026-10-01T15:00:00Z"),
        }),
      ],
    });
    expect(result.matched[0]!.flags.createdBeforeFirstMessage).toBe(true);
    expect(result.totals.overall.jobs).toBe(1);
  });

  it("flags a Job whose customer already had a Job before the first call", () => {
    const earlier = job("j0", {
      crmCustomerId: "cus_1",
      createdAt: new Date("2026-09-01T15:00:00Z"),
    });
    const later = job("j1", { crmCustomerId: "cus_1", phones: [phone("mobile", "5550000101")] });
    const result = reconcile({
      leads: leadsOf([message("+15550000101", "2026-10-05T15:00:00Z")]),
      jobs: [later, earlier],
    });
    expect(result.matched.map((m) => [m.job.crmJobId, m.flags.alreadyCustomer])).toEqual([
      ["j1", true],
    ]);
    expect(result.own.map((j) => j.crmJobId)).toEqual(["j0"]);
  });

  it("matches a Job whose phones are two Leads' to both, labelled, counted once, flagged by the earliest", () => {
    const leads = leadsOf([
      message("+15550000101", "2026-10-09T15:00:00Z"),
      message("+15550000102", "2026-10-03T15:00:00Z", "+15550000901"),
    ]);
    const result = reconcile({
      leads,
      jobs: [
        job("j1", {
          phones: [phone("mobile", "5550000101"), phone("home", "5550000102")],
          createdAt: new Date("2026-10-06T15:00:00Z"),
          amountCents: 25_000,
        }),
      ],
    });
    expect(result.matched).toHaveLength(1);
    const [match] = result.matched;
    expect(match!.leads.map((l) => l.key)).toEqual(["+15550000102", "+15550000101"]);
    expect(match!.label).toBe("matches 2 Leads: (555) 000-0102, (555) 000-0101");
    expect(match!.firstMessageAt).toEqual(new Date("2026-10-03T15:00:00Z"));
    expect(match!.flags.createdBeforeFirstMessage).toBe(false);
    expect(result.totals.overall).toEqual({ jobs: 1, amountCents: 25_000, owedCents: 0 });
    expect(result.leadsWithNoJob).toEqual([]);
  });

  it("counts a $0 Job, adding nothing", () => {
    const result = reconcile({
      leads: leadsOf([message("+15550000101", "2026-10-05T15:00:00Z")]),
      jobs: [job("j1", { phones: [phone("mobile", "5550000101")], amountCents: 0, owedCents: 0 })],
    });
    expect(result.totals.overall).toEqual({ jobs: 1, amountCents: 0, owedCents: 0 });
  });

  it("totals the matched Jobs by status, keeping the CRM's words, with the overall line", () => {
    const result = reconcile({
      leads: leadsOf([
        message("+15550000101", "2026-10-05T15:00:00Z"),
        message("+15550000102", "2026-10-05T16:00:00Z"),
        message("+15550000103", "2026-10-05T17:00:00Z"),
      ]),
      jobs: [
        job("j1", {
          phones: [phone("mobile", "5550000101")],
          status: "complete rated",
          amountCents: 30_000,
          owedCents: 0,
        }),
        job("j2", {
          phones: [phone("mobile", "5550000102")],
          status: "complete rated",
          amountCents: 12_345,
          owedCents: 2_345,
        }),
        job("j3", {
          phones: [phone("mobile", "5550000103")],
          status: "scheduled",
          amountCents: 50_000,
          owedCents: 50_000,
        }),
        job("j4", { status: "complete rated", amountCents: 99_999 }),
      ],
    });
    expect(result.totals.byStatus).toEqual([
      { status: "complete rated", jobs: 2, amountCents: 42_345, owedCents: 2_345 },
      { status: "scheduled", jobs: 1, amountCents: 50_000, owedCents: 50_000 },
    ]);
    expect(result.totals.overall).toEqual({ jobs: 3, amountCents: 92_345, owedCents: 52_345 });
  });

  it("keeps a Job with no Lead as the Client's own, and a Lead with no Job", () => {
    const result = reconcile({
      leads: leadsOf([message("+15550000101", "2026-10-05T15:00:00Z")]),
      jobs: [job("j1", { phones: [phone("mobile", "5550000199")] })],
    });
    expect(result.matched).toEqual([]);
    expect(result.own.map((j) => j.crmJobId)).toEqual(["j1"]);
    expect(result.leadsWithNoJob.map((l) => l.key)).toEqual(["+15550000101"]);
  });

  it("slices by the Job's created date, inclusive, and by the matched Lead's Source", () => {
    const leads = leadsOf([
      message("+15550000101", "2026-09-01T15:00:00Z", "+15550000900"),
      message("+15550000102", "2026-09-01T15:00:00Z", "+15550000901"),
      message("+15550000103", "2026-09-01T15:00:00Z", "+15550000901"),
    ]);
    const jobs = [
      job("sep", {
        phones: [phone("mobile", "5550000101")],
        createdAt: new Date("2026-09-30T17:00:00Z"),
      }),
      job("oct", {
        phones: [phone("mobile", "5550000102")],
        createdAt: new Date("2026-10-01T17:00:00Z"),
      }),
      job("own", { createdAt: new Date("2026-10-02T17:00:00Z") }),
    ];
    const october = reconcile({ leads, jobs, from: "2026-10-01", to: "2026-10-31" });
    expect(october.matched.map((m) => m.job.crmJobId)).toEqual(["oct"]);
    expect(october.own.map((j) => j.crmJobId)).toEqual(["own"]);
    expect(october.totals.overall.jobs).toBe(1);

    const profile = reconcile({ leads, jobs, source: "Google Business Profile" });
    expect(profile.matched.map((m) => m.job.crmJobId)).toEqual(["oct"]);
    expect(profile.own).toEqual([]);
    expect(profile.leadsWithNoJob.map((l) => l.key)).toEqual(["+15550000103"]);
  });
});
