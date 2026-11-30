// The router reads a value that looks like a number as one.
export function searchText(value: unknown): string | undefined {
  if (typeof value === "string" && value !== "") return value;
  if (typeof value === "number") return String(value);
  return undefined;
}

export function withoutDefaults<T extends object>(search: {
  [K in keyof T]?: T[K] | undefined;
}): Partial<T> {
  const next: Partial<T> = {};
  for (const key in search) {
    const value = search[key];
    if (value !== undefined) next[key] = value;
  }
  return next;
}
