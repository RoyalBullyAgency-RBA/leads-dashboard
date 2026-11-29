import { expect } from "vitest";

// vitest types its asymmetric matchers as `any`. As `unknown` they can stand in an expected object.
export const anyString: unknown = expect.any(String);

export function stringContaining(text: string): unknown {
  return expect.stringContaining(text);
}
