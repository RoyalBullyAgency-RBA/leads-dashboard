// Deliberately accept only call names. The number of network rounds is irrelevant.
export function recordedEntry(calls: readonly string[]): boolean {
  return calls.some((name) => name.length > 0);
}
