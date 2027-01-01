export type Turn = {
  text: string;
  start?: number;
  end?: number;
  role?: "Contact" | "Business" | "Automated";
  voice?: "A" | "B";
  evidence?: boolean;
};
export type Segment = { text: string; start: number; end: number };

// These cues describe a role in this passage only. Never alternate roles by index,
// guess from call direction, or reuse estimates for classification.
function role(text: string): Turn["role"] {
  const t = text.toLowerCase().replaceAll("’", "'");
  if (
    /\b(press (one|two|\d)|after the (tone|beep)|not available to take|your call (is|has been)|record your message|mailbox is full|please hold while|leave (your|a) (name|message)|automated (system|voice))\b/.test(
      t,
    )
  )
    return "Automated";
  const agent =
    /\b(thank(s| you) for calling|how (can|may) (i|we) (help|assist)|what('s| is) (your|the service) (address|zip|name|phone)|can i (get|have|take) your|we (service|serve|charge|can send|can schedule)|our (technician|office|service fee|dispatcher|team|schedule)|we (can get you|will send|have availability|offer free)|let me (get your|check our|look you up)|may i (have|get) your|who am i speaking with|get you (scheduled|on the schedule)|send (a|our) (tech|technician|plumber)|let me (check|pull up) (the schedule|your))\b/.test(
      t,
    );
  const person =
    /\b(i (need (an? |my |someone|help)|wanted to (ask|know)|would like (a|to get)|was wondering|was hoping|was looking)|i'm (looking for|having (an? |some )?(issue|problem)|calling (about|to see))|do (you|y'all) (service|serve|work in|come out|install|repair|give|offer)|can you (come|send someone|give me|fix|repair)|my (roof|sink|toilet|ac|air conditioner|water heater|furnace|unit|gutter|drain|pipe)|how much (do|would) you charge)\b/.test(
      t,
    );
  if (agent !== person) return agent ? "Business" : "Contact";
  return undefined;
}
// Voice IDs are relative to this call only. A weak or conflicting cue must
// not give a whole voice a role. Keep sparse extra voices neutral.
function speakers(segments: Segment[], groups?: number[]) {
  const result = new Map<number, Turn["role"]>();
  const cues = new Map<number, Turn["role"]>();
  if (!groups || groups.length !== segments.length) return result;
  for (const id of [0, 1]) {
    const own = segments.filter((_, i) => groups[i] === id);
    if (own.length < 2) continue;
    let business = 0,
      contact = 0,
      automated = 0;
    for (const seg of own) {
      const r = role(seg.text);
      if (r === "Business")
        business += /thank(s| you) for calling|how (can|may) (i|we) (help|assist)/i.test(seg.text)
          ? 2
          : 1;
      if (r === "Contact") contact++;
      if (r === "Automated") automated++;
    }
    if (automated >= own.length / 3) continue;
    if (business && !contact) cues.set(id, "Business");
    if (contact && !business) cues.set(id, "Contact");
    if (business >= 2 && business > contact * 2) result.set(id, "Business");
    if (contact >= 2 && contact > business * 2) result.set(id, "Contact");
  }
  // A second voice needs its own cue, even when the first one is clear.
  for (const [id, cue] of cues) {
    const other = result.get(1 - id);
    if (other && other !== cue) result.set(id, cue);
  }
  return result;
}

// Anchor neutral labels to the same side as their stronger turns. The first
// (most frequent) voice can be either side, including on callbacks.
export function businessSide(lines: Turn[]) {
  let score = 0;
  for (const line of lines) {
    if (!line.voice || !line.role || line.role === "Automated") continue;
    score += (line.voice === "A" ? 1 : -1) * (line.role === "Business" ? 1 : -1);
  }
  return score > 0 ? "A" : "B";
}
export function readable(segments: Segment[], passage?: string, groups?: number[]): Turn[] {
  if (groups?.length !== segments.length) groups = undefined;
  const roles = speakers(segments, groups);
  const distinct = groups?.includes(1);

  const quotes = new Set(passage?.split(" … ").map((s) => s.trim()));
  const turns: Turn[] = [];
  for (const [i, seg] of segments.entries()) {
    const id = groups?.[i];
    const voice = distinct && id === 0 ? "A" : distinct && id === 1 ? "B" : undefined;
    const text = seg.text.trim();
    if (!text) continue;
    const evidence = quotes.has(text);
    const parts = text.split(/(?<=[.?!])\s+(?=[A-Z])/);
    for (const part of parts.flatMap((sentence) =>
      sentence.length < 220
        ? [sentence]
        : (sentence
            .match(/.{1,175}(?=\s|$)|\S+/gu)
            ?.map((chunk) => chunk.trim())
            .filter(Boolean) ?? [sentence]),
    )) {
      const speaker = role(part) ?? (id === undefined ? undefined : roles.get(id));
      const prev = turns.at(-1);
      const continuation =
        prev && voice && !speaker && !/[.!?]$/.test(prev.text) && /^[a-z]/.test(part);
      if (
        prev &&
        prev.voice === voice &&
        (prev.role === speaker || continuation) &&
        !!prev.evidence === evidence &&
        seg.start - (prev.end ?? 0) < 1.3 &&
        seg.end - (prev.start ?? 0) < 16 &&
        prev.text.length + part.length < 185 &&
        !prev.text.endsWith("?")
      ) {
        prev.text += " " + part;
        prev.end = seg.end;
      } else {
        turns.push({
          text: part,
          ...(voice ? { voice } : {}),
          start: seg.start,
          end: seg.end,
          ...(speaker ? { role: speaker } : {}),
          ...(evidence ? { evidence: true } : {}),
        });
      }
    }
  }
  return turns;
}
