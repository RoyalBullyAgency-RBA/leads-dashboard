import { describe, expect, it } from "vitest";
import type { Message } from "@/lib/messages";
import { callIdOf, sourceLabel, transcriptsByCall, type Transcript } from "@/lib/transcripts";

const call = (id: string, at: string) =>
  ({ key: `call:${id}`, channel: "call", at: new Date(at) }) as Message;
const text = (id: string) => ({ key: `text:${id}`, channel: "text", at: new Date() }) as Message;

const transcript = (callId: string, source: string, kind: Transcript["source_kind"]) =>
  ({
    call_id: callId,
    source,
    source_kind: kind,
    source_version: null,
    text: `Made-up words of ${callId}`,
    transcribed_at: null,
    stored_at: "2026-11-19T18:00:00Z",
  }) satisfies Transcript;

describe("callIdOf", () => {
  it("reads a call's CallSling ID from its key, and none from a text", () => {
    expect(callIdOf(call("2331", "2026-10-20T14:00:00Z"))).toBe("2331");
    expect(callIdOf(text("9"))).toBeNull();
  });
});

describe("transcriptsByCall", () => {
  it("lists only the calls that have one, in the Lead's order, a file's before a model's", () => {
    const calls = [call("3", "2026-10-20T16:00:00Z"), call("2", "2026-10-20T15:00:00Z"), text("1")];
    const rows = [
      transcript("2", "Zed/model", "model"),
      transcript("2", "Sheet.xlsx", "file"),
      transcript("99", "Sheet.xlsx", "file"),
    ];
    const grouped = transcriptsByCall(calls, rows);
    expect(grouped.map((g) => g.call.key)).toEqual(["call:2"]);
    expect(grouped[0]!.transcripts.map((t) => t.source)).toEqual(["Sheet.xlsx", "Zed/model"]);
  });
});

describe("sourceLabel", () => {
  it("names a file", () => {
    expect(sourceLabel(transcript("1", "Callsling Jobs August 2025.xlsx", "file"))).toBe(
      "From the file Callsling Jobs August 2025.xlsx",
    );
  });

  it("names a model with its revision and the day it ran, in Central time", () => {
    const run = {
      ...transcript("1", "Qwen/Qwen3-ASR-1.7B-hf", "model"),
      source_version: "abc1234",
      transcribed_at: "2026-11-20T03:30:00Z",
    };
    expect(sourceLabel(run)).toBe(
      "From the model Qwen/Qwen3-ASR-1.7B-hf (abc1234), transcribed Nov 19",
    );
    expect(sourceLabel({ ...run, source_version: null, transcribed_at: null })).toBe(
      "From the model Qwen/Qwen3-ASR-1.7B-hf",
    );
  });
});
