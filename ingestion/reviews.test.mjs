import { test } from "node:test";
import assert from "node:assert/strict";
import { bridge } from "./review.mjs";
import { processEvent, planUpdates } from "./incremental.mjs";
const source = {
  id: "call:1",
  client: "demo",
  contact: "5550100",
  at: "2026-04-10T02:00:00Z",
  text: "Do you serve my area?",
};
const review = {
  id: source.id,
  c: "business",
  p: "person",
  code: "I",
  summary: "Asked about coverage",
  passage: [{ text: source.text }],
};
const infer = (e) => ({ verdict: "Inquiry", passage: e.text, conversation_summary: e.text });
test("review binds evidence to one dated identity, never to a later reply", () => {
  const later = { ...source, id: "text:2", at: "2026-05-02T10:00:00Z", text: "Thanks" };
  const reply = { ...review, id: later.id, code: "F", passage: [], summary: "Acknowledged" };
  const [first, last] = bridge([reply, review], [source, later], "rev");
  assert.equal(first.conversation_summary, review.summary);
  assert.equal(last.verdict, "Other");
  assert.match(last.conversation_summary, /Acknowledged/);
  assert.equal(last.transcript, null);
  assert.throws(() => bridge([review, reply], [source, { ...later, client: "different" }], "rev"));
  assert.throws(() => bridge([review], [{ ...source, text: "hello" }], "rev"));
  assert.throws(() => bridge([review, review], [source], "rev"));
  const [hold] = bridge([{ ...review, code: "H" }], [source], "rev");
  assert.equal(hold.verdict, "Unclear");
  assert.equal(hold.transcript, null);
  assert.equal(hold.passage, null);
});
test("silence, late speech, simultaneous replay and tenant isolation", async () => {
  const state = {};
  let n = 0;
  const run = (e) =>
    processEvent(state, e, (x) => {
      n++;
      return infer(x);
    });
  await run({ ...source, text: " " });
  assert.equal(n, 0);
  await Promise.all([run(source), run(source)]);
  await run(source);
  assert.equal(n, 1);
  await run({ ...source, client: "second" });
  assert.equal(n, 2);
  const [job] = planUpdates([source, source], {});
  assert.deepEqual(planUpdates([source], { [job.key]: job.version }), []);
});
test("retry, unsupported evidence and stale inference cannot displace a newer correction", async () => {
  const state = {};
  await assert.rejects(
    processEvent(state, source, () => {
      throw Error("offline");
    }),
  );
  await assert.rejects(
    processEvent(state, source, () => ({ ...infer(source), passage: "made up" })),
  );
  let resolve;
  const pending = processEvent(
    state,
    source,
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const corrected = { ...source, text: "Can you fix the roof?" };
  const current = processEvent(state, corrected, infer);
  resolve(infer(source));
  const [result] = await current;
  assert.equal(result.passage, corrected.text);
  await pending;
  const early = { ...source, id: "call:0", at: "2026-03-09T10:00:00Z" };
  const rows = await processEvent(state, early, infer);
  assert.deepEqual(
    rows.map((r) => r.event_id),
    [early.id, source.id],
  );
});
test("timed speech stays with its original review and is withheld on hold", () => {
  const segments = [{ start: 0, end: 2.4, text: source.text, group: 0 }];
  const timed = { ...source, segments };
  assert.deepEqual(bridge([review], [timed], "demo")[0].segments, segments);
  assert.equal(bridge([{ ...review, code: "H" }], [timed], "demo")[0].segments, null);
  for (const bad of [{ text: "Other call" }, { start: -1 }, { start: 4 }]) {
    assert.throws(() =>
      bridge([review], [{ ...source, segments: [{ ...segments[0], ...bad }] }], "demo"),
    );
  }
});
