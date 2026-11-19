// What the Client pages' addresses share (#174).

// The router reads a value that looks like a number as one.
export function searchText(value: unknown): string | undefined {
  if (typeof value === "string" && value) return value;
  if (typeof value === "number") return String(value);
  return undefined;
}

// A search with each choice set back to its default left out, so it leaves the address.
export function withoutDefaults<T extends object>(search: {
  [K in keyof T]?: T[K] | undefined;
}): T {
  const next = { ...search } as Record<string, unknown>;
  for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
  return next as T;
}
