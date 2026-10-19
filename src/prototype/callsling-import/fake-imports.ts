// PROTOTYPE, throwaway: made-up imported calls in the shape of the real Call Reports export
// (research/callsling-2026-10-19.md). Calls per campaign, Sources, statuses and dates follow the
// real file; every phone number is a made-up 555 number. Nothing is stored: they're added in the
// browser to what the app reads.
import type { StoredDelivery } from "@/lib/callsling";
import type { CallSlingNumber } from "@/lib/clients";

export const IMPORT_FILE = "call-reports-10-18-2026.csv";
export const IMPORTED_AT = "2026-10-19T03:40:00Z";
export const IMPORTED_BY = "Claude (for Stefan)";

type Campaign = {
  campaignId: number;
  name: string;
  company: string;
  calls: number;
  sources: string[];
};

// Campaign IDs and companies from the portal (research/callsling-2026-10-18.md); call counts
// from the 2026-10-19 export.
const CAMPAIGNS: Campaign[] = [
  {
    campaignId: 13080964,
    name: "Anderson Plumbing",
    company: "Anderson Plumbing",
    calls: 573,
    sources: ["Google Organic", "Google Adwords", "Facebook"],
  },
  {
    campaignId: 13082531,
    name: "WB Roofing",
    company: "Flying Cow Roofing",
    calls: 371,
    sources: ["Google Organic", "AI Agent - FB"],
  },
  {
    campaignId: 13074392,
    name: "RoyalBully Agency",
    company: "RoyalBully Agency",
    calls: 302,
    sources: ["Google Organic"],
  },
  {
    campaignId: 13082339,
    name: "Nu Sunn",
    company: "Nu Sunn",
    calls: 166,
    sources: ["Google GBP"],
  },
  {
    campaignId: 13081252,
    name: "North Dallas Roofing Camp",
    company: "North Dallas Roofing",
    calls: 141,
    sources: ["Google Organic", "Homebase Roofing"],
  },
  {
    campaignId: 13082681,
    name: "Trake Construction",
    company: "Trake Construction",
    calls: 46,
    sources: ["AI Agent - FB"],
  },
  {
    campaignId: 13082801,
    name: "Art HVAC",
    company: "Art Electric & HVAC",
    calls: 20,
    sources: ["Main Number"],
  },
  {
    campaignId: 13082851,
    name: "Johns Roofing",
    company: "Johns Roofing",
    calls: 4,
    sources: ["AI Agent - FB"],
  },
  {
    campaignId: 13082853,
    name: "Drainiacz",
    company: "Drainiacz",
    calls: 2,
    sources: ["Google Organic"],
  },
  {
    campaignId: 13082737,
    name: "Art Electric & HVAC",
    company: "Art Electric & HVAC",
    calls: 1,
    sources: ["AI Agent - FB"],
  },
];

const STATUSES: [string, number][] = [
  ["completed", 976],
  ["Missed", 254],
  ["no-answer", 179],
  ["", 141],
  ["busy", 42],
  ["failed", 24],
  ["Recording", 10],
];
const TAGS: [string, number][] = [
  ["All", 1505],
  ["Existing customer", 55],
  ["Other", 27],
  ["New Customer", 21],
  ["Spam'ish", 18],
];
const CITIES = [
  "TX",
  "DALLAS, TX",
  "GRAND PRAIRIE, TX",
  "PLANO, TX",
  "FRISCO, TX",
  "IRVING, TX",
  "",
];

const FIRST = Date.parse("2025-10-28T14:42:00Z");
const LAST = Date.parse("2026-10-18T15:37:00Z");

// The real test call that also came by webhook (call_id 43335931): imported too, so the
// prototype shows one call from two sources.
const WEBHOOK_TEST_CALL = 43335931;

export type ImportedRow = Record<string, string>;

export type FakeImport = {
  deliveries: StoredDelivery[];
  labels: CallSlingNumber[];
  rows: ImportedRow[];
  perCampaign: { campaign: string; company: string; added: number }[];
};

let cached: FakeImport | null = null;

export function fakeImport(): FakeImport {
  if (cached) return cached;
  const random = seeded(20261019);
  const pick = <T>(weighted: [T, number][]): T => {
    const total = weighted.reduce((sum, [, w]) => sum + w, 0);
    let roll = random() * total;
    for (const [value, w] of weighted) {
      roll -= w;
      if (roll <= 0) return value;
    }
    return weighted[0]![0];
  };

  const deliveries: StoredDelivery[] = [];
  const labels: CallSlingNumber[] = [];
  const rows: ImportedRow[] = [];
  let callId = 42229100;
  let trackingId = 990001;

  for (const campaign of CAMPAIGNS) {
    const numbers = campaign.sources.map((source, i) => {
      const id = trackingId++;
      const phone = `+1469555${String(1000 + (id % 1000) + i).padStart(4, "0")}`;
      labels.push({ tracking_number_id: String(id), phone_number: phone, source });
      return { id, phone, source };
    });
    // prototype/client-view: a pool of callers per campaign, so some people call more than once.
    const callers = Array.from(
      { length: Math.max(3, Math.round(campaign.calls * 0.6)) },
      () => `+1214555${String(Math.floor(random() * 10000)).padStart(4, "0")}`,
    );
    for (let n = 0; n < campaign.calls; n++) {
      const number = numbers[Math.floor(random() * numbers.length)]!;
      const at = new Date(FIRST + random() * (LAST - FIRST));
      const status = pick(STATUSES);
      const answered = status === "completed" || status === "Recording";
      const duration = answered ? Math.floor(5 + random() * 600) : 0;
      const caller = callers[Math.floor(random() * callers.length)]!;
      callId += 1 + Math.floor(random() * 600);
      const id = campaign.name === "RoyalBully Agency" && n === 0 ? WEBHOOK_TEST_CALL : callId;
      const when = id === WEBHOOK_TEST_CALL ? new Date("2026-10-17T16:31:00Z") : at;
      const row: ImportedRow = {
        Company: campaign.name,
        Source: number.source,
        "Date & Time": eastern(when),
        "Caller Number": usFormat(id === WEBHOOK_TEST_CALL ? "+19728469992" : caller),
        "Tracking Number": usFormat(number.phone),
        Location: CITIES[Math.floor(random() * CITIES.length)]!,
        "Call Status": id === WEBHOOK_TEST_CALL ? "completed" : status,
        Duration: id === WEBHOOK_TEST_CALL ? "3" : String(duration),
        Tag: pick(TAGS),
        Recording: `https://callsling.com/recording-${id}`,
        Notes: random() < 0.04 ? "Made-up note" : "",
      };
      rows.push(row);
      const payload = {
        event: "csv-import",
        timestamp: Math.floor(when.getTime() / 1000),
        import: { file: IMPORT_FILE, imported_at: IMPORTED_AT, imported_by: IMPORTED_BY, row },
        call: {
          call_id: id,
          call_duration: row["Duration"] === "" ? null : Number(row["Duration"]),
          caller_phone_number: id === WEBHOOK_TEST_CALL ? "+19728469992" : caller,
          call_status: row["Call Status"] || null,
          direction: null,
          tracking_phone_number: number.phone,
          tracking_number_id: number.id,
          recording_url: row["Recording"],
          company: { company_name: campaign.company, company_id: `p-${campaign.campaignId}` },
          campaign: { campaign_name: campaign.name, campaign_id: campaign.campaignId },
        },
      };
      deliveries.push({
        id: `prototype-import-${id}`,
        received_at: IMPORTED_AT,
        content_type: "text/csv",
        body: JSON.stringify(row),
        payload,
      });
    }
  }

  cached = {
    deliveries,
    labels,
    rows: rows.sort((a, b) => b["Recording"]!.localeCompare(a["Recording"]!)),
    perCampaign: CAMPAIGNS.map((c) => ({ campaign: c.name, company: c.company, added: c.calls })),
  };
  return cached;
}

export function isImported(deliveryId: string): boolean {
  return deliveryId.startsWith("prototype-import-");
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const easternFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/New_York",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function eastern(date: Date): string {
  const p = Object.fromEntries(easternFormat.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p["day"]}-${p["month"]}-${p["year"]} ${p["hour"]}:${p["minute"]}`;
}

function usFormat(e164: string): string {
  const d = e164.replace(/\D/g, "").slice(-10);
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}
