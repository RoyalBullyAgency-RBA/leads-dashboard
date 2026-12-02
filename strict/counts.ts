// Counts of allowed problems per file and rule, in the shape of ESLint's suppressions file:
// { "<file>": { "<rule>": { "count": <n> } } }. Any tool's problems can be kept in this shape.
// Nothing here reads the disk or runs git, so the comparison can be tested on its own.

export type Counts = Map<string, Map<string, number>>;

/** ESLint's own file of allowed problems, which it reads by default. */
export const suppressionsFile = "eslint-suppressions.json";

/** A count that is higher than the one it is held to. */
export type Excess = { file: string; rule: string; allowed: number; actual: number };

function entriesOf(value: unknown, where: string): [string, unknown][] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${where} is not an object`);
  }
  return Object.entries(value);
}

export function parseCounts(json: string, source: string): Counts {
  const parsed: unknown = JSON.parse(json);
  const counts: Counts = new Map();
  for (const [file, rules] of entriesOf(parsed, source)) {
    const perRule = new Map<string, number>();
    for (const [rule, entry] of entriesOf(rules, `${source}: ${file}`)) {
      const count = new Map(entriesOf(entry, `${source}: ${rule} in ${file}`)).get("count");
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1) {
        throw new Error(`${source}: the count of ${rule} in ${file} is not a whole number above 0`);
      }
      perRule.set(rule, count);
    }
    if (perRule.size > 0) counts.set(file, perRule);
  }
  return counts;
}

/** As ESLint writes its suppressions file. */
export function formatCounts(counts: Counts): string {
  const files = [...counts]
    .filter(([, rules]) => rules.size > 0)
    .map(([file, rules]): [string, unknown] => [
      file,
      Object.fromEntries([...rules].map(([rule, count]) => [rule, { count }])),
    ]);
  return JSON.stringify(Object.fromEntries(files), null, 2);
}

function add(counts: Counts, file: string, rules: Map<string, number>): void {
  const perRule = counts.get(file) ?? new Map<string, number>();
  for (const [rule, count] of rules) perRule.set(rule, (perRule.get(rule) ?? 0) + count);
  counts.set(file, perRule);
}

/** Every path that was renamed takes its counts to the new path. */
export function moveAll(counts: Counts, renames: ReadonlyMap<string, string>): Counts {
  const moved: Counts = new Map();
  for (const [file, rules] of counts) add(moved, renames.get(file) ?? file, rules);
  return moved;
}

/**
 * A file that was renamed and is gone from its old path takes its counts to its new one, so a
 * rename needs no new entries. Counts already at the new path, from a prune, are kept.
 */
export function carry(
  counts: Counts,
  renames: ReadonlyMap<string, string>,
  exists: (file: string) => boolean,
): Counts {
  const carried: Counts = new Map();
  for (const [file, rules] of counts) {
    const target = renames.get(file);
    add(carried, target !== undefined && !exists(file) ? target : file, rules);
  }
  return carried;
}

/** The lower count of each file and rule in both; one that either lacks allows none. */
export function lowest(a: Counts, b: Counts): Counts {
  const low: Counts = new Map();
  for (const [file, rules] of a) {
    const perRule = new Map<string, number>();
    for (const [rule, count] of rules) {
      const other = b.get(file)?.get(rule);
      if (other !== undefined) perRule.set(rule, Math.min(count, other));
    }
    if (perRule.size > 0) low.set(file, perRule);
  }
  return low;
}

/** Where `counts` has more than `limits`. A file or rule that `limits` lacks allows none. */
function above(counts: Counts, limits: Counts): Excess[] {
  return [...counts].flatMap(([file, rules]) =>
    [...rules]
      .map(([rule, actual]) => ({ file, rule, allowed: limits.get(file)?.get(rule) ?? 0, actual }))
      .filter(({ allowed, actual }) => actual > allowed),
  );
}

export type Comparison = {
  /** Problems found beyond what is recorded. */
  exceeded: Excess[];
  /** Recorded counts above what is found: `allowed` is what was found. */
  stale: Excess[];
  /** Recorded counts above the default branch's. Empty when it records none yet. */
  raised: Excess[];
};

/**
 * `recorded` is what the branch allows, `found` what the tool finds now, and `limits` what the
 * default branch allows, at today's paths, or undefined on the first landing.
 */
export function compare(recorded: Counts, found: Counts, limits: Counts | undefined): Comparison {
  return {
    exceeded: above(found, recorded),
    stale: above(recorded, found),
    raised: limits === undefined ? [] : above(recorded, limits),
  };
}

/** At most `limit` lines, so the end of the output keeps the cause. */
export function formatExcess(
  title: string,
  excesses: Excess[],
  limit: number,
  [high, low] = ["has", "allowed"],
): string[] {
  if (excesses.length === 0) return [];
  const shown = excesses.slice(0, limit).map(({ file, rule, allowed, actual }) => {
    return `  ${file}  ${rule}  ${high} ${String(actual)}, ${low} ${String(allowed)}`;
  });
  const more = excesses.length - shown.length;
  return ["", title, ...shown, ...(more > 0 ? [`  and ${String(more)} more`] : [])];
}
