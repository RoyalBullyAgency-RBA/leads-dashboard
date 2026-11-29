// What scripts/load-callsling-history.mjs reads from a saved copy of CallSling, and what it counts.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  ENDPOINT_NAMES,
  endpointOf,
  type Endpoint,
} from "../supabase/functions/_shared/callsling-rows.ts";

const endpoint = z.enum(ENDPOINT_NAMES);

const anyEntry = z.object({ endpoint: z.unknown() });
const keptEntry = z.object({
  endpoint,
  http: z.unknown(),
  file: z.string(),
  sha256: z.unknown(),
  fetched_at: z.unknown(),
});

export type CopyPage = { endpoint: Endpoint; read_at: unknown; body: string };

/** The copy's pages of the endpoints the app keeps, and what is wrong with any of them. */
export function readCopy(folder: string): { pages: CopyPage[]; problems: string[] } {
  const pages: CopyPage[] = [];
  const problems: string[] = [];
  for (const line of readFileSync(join(folder, "manifest.jsonl"), "utf8").split(/\r?\n/u)) {
    if (line.trim() === "") continue;
    const json: unknown = JSON.parse(line);
    if (endpointOf(anyEntry.parse(json).endpoint) === null) continue;
    const entry = keptEntry.parse(json);
    if (entry.http !== 200) {
      problems.push(`${entry.file}: CallSling answered HTTP ${String(entry.http)}`);
      continue;
    }
    const bytes = readFileSync(join(folder, entry.file));
    if (createHash("sha256").update(bytes).digest("hex") !== entry.sha256) {
      problems.push(`${entry.file}: its sha256 doesn't match the manifest`);
      continue;
    }
    pages.push({
      endpoint: entry.endpoint,
      read_at: entry.fetched_at,
      body: bytes.toString("utf8"),
    });
  }
  return { pages, problems };
}

const loaded = z.object({
  pages: z.array(z.object({ endpoint, rows: z.number(), stored: z.number() })),
});

/** What callsling-history-load answered, added up by endpoint. */
export class LoadTally {
  readonly #totals = new Map<Endpoint, { pages: number; rows: number; stored: number }>();

  add(answer: unknown): void {
    for (const page of loaded.parse(answer).pages) {
      const total = this.#totals.get(page.endpoint) ?? { pages: 0, rows: 0, stored: 0 };
      total.pages++;
      total.rows += page.rows;
      total.stored += page.stored;
      this.#totals.set(page.endpoint, total);
    }
  }

  report(): string[] {
    return [
      "\nendpoint           pages   rows  stored now",
      ...[...this.#totals].map(
        ([name, t]) =>
          `${name.padEnd(18)} ${String(t.pages).padStart(5)} ${String(t.rows).padStart(6)} ${String(t.stored).padStart(11)}`,
      ),
    ];
  }
}

const refusal = z.object({ error: z.string() });

/** The function's own reason, when it answered with one, or else the error's. */
export async function whyNotLoaded(
  error: unknown,
  response: Response | undefined,
): Promise<string> {
  const body: unknown = await response?.json().catch(() => null);
  const answered = refusal.safeParse(body);
  if (answered.success) return answered.data.error;
  return error instanceof Error ? error.message : String(error);
}
