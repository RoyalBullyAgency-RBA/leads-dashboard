// A text column the database checks against a list arrives typed as any string: this narrows it
// to the list, and throws on a value outside it, which the check makes unreachable.
export function oneOf<const T extends string>(allowed: readonly T[], value: string): T {
  const found = allowed.find((option) => option === value);
  if (found === undefined) {
    throw new Error(`Unexpected value "${value}": expected one of ${allowed.join(", ")}`);
  }
  return found;
}

export function oneOrNullOf<const T extends string>(
  allowed: readonly T[],
  value: string | null,
): T | null {
  return value === null ? null : oneOf(allowed, value);
}
