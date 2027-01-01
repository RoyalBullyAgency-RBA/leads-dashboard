import { createHash } from "node:crypto";
const version = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const compare = (a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id);
function meaningful(e) {
  if (!e.client || !e.contact || !e.id || !Number.isFinite(Date.parse(e.at)))
    throw Error("Missing identity or time");
  return !!e.text?.trim();
}
export function planUpdates(events, completed) {
  const groups = new Map();
  for (const e of events) {
    if (!meaningful(e)) continue;
    const key = version([e.client, e.contact]);
    if (!groups.has(key)) groups.set(key, new Map());
    groups
      .get(key)
      .set(e.id, { id: e.id, at: e.at, text: e.text.trim(), direction: e.direction ?? null });
  }
  return Array.from(groups, ([key, group]) => {
    const events = [...group.values()].sort(compare);
    return { key, events, version: version(events) };
  }).filter((job) => completed[job.key] !== job.version);
}

// Serialize per contact. Store only a prefix of accepted results. A correction
// invalidates later summaries, never earlier ones. Retry resumes at the failed event.
const running = new WeakMap();
const providers = new WeakMap();
export async function processEvent(state, event, infer) {
  if (!meaningful(event)) return [];
  const key = version([event.client, event.contact]);
  const group = (state[key] ??= { events: [], results: [] });
  const i = group.events.findIndex((x) => x.id === event.id);
  const previous = group.events[i];
  if (previous && Date.parse(previous.at) !== Date.parse(event.at))
    throw Error("Event timestamp changed");
  if (!previous || previous.text !== event.text || previous.direction !== event.direction) {
    if (previous) group.events.splice(i, 1);
    group.events.push({ ...event });
    group.events.sort(compare);
    group.results.length = Math.min(
      group.results.length,
      group.events.findIndex((x) => x.id === event.id),
    );
  }
  providers.set(group, infer);
  if (running.has(group)) return running.get(group);
  const run = async () => {
    while (group.results.length < group.events.length) {
      const index = group.results.length;
      const current = group.events[index];
      const prior = group.results.at(-1);
      const answer = await providers.get(group)(
        { ...current },
        prior?.conversation_summary ?? null,
      );
      if (group.results.length !== index || group.events[index] !== current) continue;
      if (
        !["Inquiry", "Spam", "Other", "Unclear"].includes(answer?.verdict) ||
        !answer.conversation_summary?.trim() ||
        (answer.verdict === "Inquiry" && !answer.passage?.trim()) ||
        (answer.passage && !current.text.includes(answer.passage))
      )
        throw Error("Unsupported review");
      group.results.push({
        client_id: current.client,
        contact: current.contact,
        event_id: current.id,
        occurred_at: current.at,
        verdict: answer.verdict,
        passage: answer.passage || null,
        call_summary: current.id.startsWith("call:") ? (answer.call_summary ?? null) : null,
        transcript: current.id.startsWith("call:") ? current.text : null,
        conversation_summary: answer.conversation_summary,
        revision: version([prior?.revision, current.id, current.text, current.direction, answer]),
      });
    }
    return group.results.slice();
  };
  const work = run().finally(() => running.delete(group));
  running.set(group, work);
  return work;
}
