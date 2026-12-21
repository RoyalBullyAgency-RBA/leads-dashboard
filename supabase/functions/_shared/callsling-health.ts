import { objectOf, parse, relayFailureOf, type CallSlingAnswer } from "./callsling-api.ts";
import { SIGNATURE_KEY_SECRET, redactKey } from "./callsling-keys.ts";

type HealthStatus = "ok" | "failed" | "warn" | "info" | "not-reached";

export type HealthResult = {
  system: "callsling";
  key: string;
  status: HealthStatus;
  message: string;
  retry_at?: string | null;
};

export const CHAIN = ["server", "relay-secret", "allowlist", "api-key", "rate-limit"] as const;
export type ChainLink = (typeof CHAIN)[number];

export const LABELS: Record<ChainLink, string> = {
  server: "Our server",
  "relay-secret": "Relay secret",
  allowlist: "CallSling's allowlist",
  "api-key": "API key",
  "rate-limit": "Rate limit",
};

export type ChainCheck =
  | { kind: "answer"; answer: CallSlingAnswer; retryAt?: string | null }
  | { kind: "relay-missing"; reason: string }
  | { kind: "no-api-key"; reason: string };

// "HTTP Token: Access denied".
const API_KEY_CODES = [1001];
// "Please try again later", then "Please try after 10 minutes".
export const RATE_LIMIT_CODES = [1013, 1014];

const OK: Record<ChainLink, string> = {
  server: "Our server's relay answered.",
  "relay-secret": "The relay accepted the app.",
  allowlist: "CallSling answered our server.",
  "api-key": "CallSling accepted the API key.",
  "rate-limit": "Not limited.",
};

export function chainResults(check: ChainCheck, secrets: string[]): HealthResult[] {
  const results = resultsOf(check);
  return results.map((each) => ({
    ...each,
    message: secrets
      .filter(Boolean)
      .reduce((text, secret) => redactKey(text, secret), each.message),
  }));
}

function resultsOf(check: ChainCheck): HealthResult[] {
  switch (check.kind) {
    case "relay-missing":
      return [
        result(
          "server",
          "not-reached",
          "Not reached: nothing was sent, as the relay isn't set up in Lovable.",
        ),
        ...failAt("relay-secret", check.reason).slice(1),
      ];
    case "no-api-key":
      return failAt("api-key", check.reason).slice(CHAIN.indexOf("api-key"));
    case "answer":
      break;
  }
  const { answer } = check;
  switch (answer.kind) {
    case "no-relay":
      return failAt("server", relayFailureOf(answer));
    case "refused":
      return failAt("relay-secret", relayFailureOf(answer));
    case "unreachable":
      return failAt("allowlist", relayFailureOf(answer));
    case "answered":
      break;
  }
  const parsed = parse(answer.body);
  // CallSling refuses a key or an address in JSON, so an answer that isn't says nothing about
  // the key.
  if (parsed === undefined) {
    const body = answer.body.trim() === "" ? "an empty body" : "a body that isn't JSON";
    return failAt(
      "api-key",
      `CallSling answered ${String(answer.status)} with ${body}, so its API is broken at CallSling's end and the key can't be checked.`,
    );
  }
  const said = messageIn(parsed);
  const told = `CallSling answered ${String(answer.status)}${said !== null ? `: ${said}` : ""}`;
  const code = codeIn(parsed);
  if (answer.status === 403 && /IP is not authori[sz]ed/i.test(said ?? answer.body))
    return failAt("allowlist", told);
  if (code !== null && API_KEY_CODES.includes(code)) return failAt("api-key", told);
  if (code !== null && RATE_LIMIT_CODES.includes(code)) {
    return [
      ...CHAIN.slice(0, -1).map((link) => result(link, "ok", OK[link])),
      {
        ...result(
          "rate-limit",
          "warn",
          `CallSling's rate limit: ${said ?? `code ${String(code)}.`}`,
        ),
        retry_at: check.retryAt ?? null,
      },
    ];
  }
  return CHAIN.map((link) => result(link, "ok", OK[link]));
}

export function relayProbeResults(answer: CallSlingAnswer, secrets: string[]): HealthResult[] {
  const results =
    answer.kind === "no-relay"
      ? failAt("server", relayFailureOf(answer))
      : answer.kind === "refused" && answer.status !== 405
        ? failAt("relay-secret", relayFailureOf(answer))
        : failAt("allowlist", "");
  return results.slice(0, CHAIN.indexOf("allowlist")).map((each) => ({
    ...each,
    message: secrets
      .filter(Boolean)
      .reduce((text, secret) => redactKey(text, secret), each.message),
  }));
}

function failAt(link: ChainLink, message: string): HealthResult[] {
  const at = CHAIN.indexOf(link);
  return CHAIN.map((each, i) =>
    i < at
      ? result(each, "ok", OK[each])
      : i === at
        ? result(each, "failed", message)
        : result(each, "not-reached", `Not reached: ${LABELS[link]} failed first.`),
  );
}

export function signatureKeyResult(set: boolean): HealthResult {
  return set
    ? result("signature-key", "ok", "Set in Lovable.")
    : result(
        "signature-key",
        "failed",
        `No signature key set in Lovable (secret ${SIGNATURE_KEY_SECRET}), so every delivery is refused.`,
      );
}

function result(key: string, status: HealthStatus, message: string): HealthResult {
  return { system: "callsling", key, status, message };
}

export function codeIn(parsed: unknown): number | null {
  const object = objectOf(parsed);
  if (object === null) return null;
  const said = objectOf(object["error"]) ?? object;
  const code = Number(said["code"]);
  return said["code"] !== null && said["code"] !== undefined && Number.isFinite(code) ? code : null;
}

export function messageIn(parsed: unknown): string | null {
  const object = objectOf(parsed);
  if (object === null) return null;
  const error = object["error"];
  for (const said of [object["message"], error, objectOf(error)?.["message"]]) {
    if (typeof said === "string" && said.trim() !== "") return said;
  }
  return null;
}
