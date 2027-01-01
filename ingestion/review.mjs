import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const key = (...parts) => JSON.stringify(parts);
function bind(map, a, b) {
  if (!a || !b || (map.has(a) && map.get(a) !== b)) throw Error("Inconsistent review mapping");
  map.set(a, b);
}
export function bridge(rows, sources, revision) {
  const raw = new Map(),
    clients = new Map(),
    people = new Map(),
    seen = new Set(),
    histories = new Map();
  for (const s of sources) {
    if (raw.has(s.id)) throw Error("Ambiguous source");
    raw.set(s.id, s);
  }
  return [...rows]
    .sort(
      (a, b) =>
        Date.parse(raw.get(a.id)?.at) - Date.parse(raw.get(b.id)?.at) || a.id.localeCompare(b.id),
    )
    .map((row) => {
      const source = raw.get(row.id);
      if (
        !source ||
        seen.has(row.id) ||
        !row.c ||
        !row.p ||
        !source.contact ||
        !source.client ||
        !Number.isFinite(Date.parse(source.at)) ||
        (row.t && Date.parse(row.t) !== Date.parse(source.at))
      )
        throw Error("Missing, duplicate or changed event");
      seen.add(row.id);
      const person = key(source.client, source.contact);
      bind(clients, row.c, source.client);
      bind(clients, "reverse:" + source.client, row.c);
      bind(people, key(row.c, row.p), person);
      bind(people, "reverse:" + person, key(row.c, row.p));
      const held = row.code === "H" || !["I", "R", "U", "S", "F", "O"].includes(row.code);
      const parts = held ? [] : (row.passage ?? []).map((x) => x.text?.trim()).filter(Boolean);
      if (source.text !== undefined && parts.some((part) => !source.text.includes(part)))
        throw Error("Passage not in source");
      const demand = ["I", "R"].includes(row.code);
      if (demand && !parts.length) throw Error("Missing inquiry passage");
      const verdict = demand
        ? "Inquiry"
        : held || row.code === "U"
          ? "Unclear"
          : row.code === "S"
            ? "Spam"
            : "Other";
      const history = histories.get(person) ?? {};
      if (demand) history.request = row.summary;
      if (!held && row.code !== "U" && row.summary) history.latest = row.summary;
      histories.set(person, history);
      const summary = held ? "Held for review" : row.summary;
      const call = row.id.startsWith("call:");
      const segments =
        call && !held && source.segments?.length
          ? source.segments.map(({ text, start, end, group }) => {
              if (
                typeof text !== "string" ||
                !Number.isFinite(start) ||
                !Number.isFinite(end) ||
                start < 0 ||
                end < start ||
                (group !== undefined && !Number.isInteger(group))
              )
                throw Error("Invalid speech segment");
              return { text: text.trim(), start, end, ...(group === undefined ? {} : { group }) };
            })
          : null;
      if (segments && segments.map((s) => s.text).join(" ") !== source.text)
        throw Error("Speech does not match transcript");
      return {
        segments,
        client_id: source.client,
        contact: source.contact,
        event_id: row.id,
        occurred_at: source.at,
        verdict,
        passage: parts.join(" … ") || null,
        call_summary: call ? summary : null,
        transcript: call && !held ? source.text || null : null,
        conversation_summary:
          [
            ...new Set([history.request, history.latest, held ? summary : null].filter(Boolean)),
          ].join(" ") ||
          summary ||
          null,
        revision,
      };
    });
}

// Read the private exports locally. No network, database credentials or raw output.
export function snapshot(root, bindings, voices = {}) {
  const manifest = JSON.parse(readFileSync(join(root, "seed-v1/manifest.json"), "utf8"));
  const replay = JSON.parse(readFileSync(join(root, "seed-v1/replay.json"), "utf8"));
  const expected = { ...manifest.inputs, "seed-v1/events.jsonl": replay.outputs["events.jsonl"] };
  const read = (file) => {
    const bytes = readFileSync(join(root, file));
    if (digest(bytes) !== expected[file]) throw Error("Snapshot changed since review");
    return bytes
      .toString("utf8")
      .replace(/^\uFEFF/, "")
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line));
  };
  const rows = read("seed-v1/events.jsonl");
  const recordings = new Map(
    read("verified/transcripts.jsonl").map((t) => ["call:" + t.call_id, t]),
  );
  const sources = read("mvp/events.jsonl")
    .filter((e) => e.c)
    .map((e) => {
      const t = recordings.get(e.id);
      const voice = t && voices[t.call_id];
      const groups =
        voice && t.sha256 && voice.sha256 === t.sha256 && voice.groups?.length === t.segments.length
          ? voice.groups
          : undefined;
      return {
        id: e.id,
        client: e.c,
        contact: e.p,
        at: e.t,
        segments: t?.segments.map(({ text, start, end }, index) => ({
          text,
          start,
          end,
          group: groups?.[index],
        })),
        text: t ? t.segments.map((s) => s.text.trim()).join(" ") : e.msg || "",
      };
    });
  if (rows.length !== sources.length) throw Error("Incomplete review");
  const aliases = new Map(sources.map((s) => [s.id, s]));
  if (rows.some((r) => r.c !== aliases.get(r.id)?.client || r.p !== aliases.get(r.id)?.contact))
    throw Error("Snapshot identity mismatch");
  if (bindings) {
    const byId = new Map(bindings.map((b) => [b.id, b]));
    if (byId.size !== bindings.length || bindings.length !== sources.length)
      throw Error("Incomplete or ambiguous bindings");
    for (const source of sources) {
      const b = byId.get(source.id);
      if (
        !b ||
        b.c !== source.client ||
        b.p !== source.contact ||
        Date.parse(b.at) !== Date.parse(source.at)
      )
        throw Error("Unverified identity binding");
      source.client = b.client;
      source.contact = b.contact;
    }
  }
  return bridge(rows, sources, digest(JSON.stringify([rows, sources])));
}
