// A test's way to say a value must be there: it fails the test where a `!` would only hide it.
export function defined<T>(value: T | null | undefined): T {
  if (value === undefined || value === null) throw new Error("Expected a value, got none");
  return value;
}
