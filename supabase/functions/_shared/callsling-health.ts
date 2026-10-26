// Health's CallSling chain (#98, spec #95). A request to CallSling passes our server, then the
// relay's secret, then CallSling's allowlist of our server's address, the API key and the rate
// limit (ADR 0001). One answer tells how far it got: the parts before the one that failed are OK,
// that one failed, and the ones after it weren't reached. Every writer turns its answer into
// Health's results here: the sync, and "Check now". Plain Web APIs only, so the edge functions and
// the tests share it.
import type { CallSlingAnswer } from "./callsling-api.ts";
import { SIGNATURE_KEY_SECRET, redactKey } from "./callsling-keys.ts";

export type HealthStatus = "ok" | "failed" | "warn" | "info" | "not-reached";

// One row's result, as public.record_health() takes it (supabase/migrations/*_health.sql).
export type HealthResult = {
  system: "callsling";
  key: string;
  status: HealthStatus;
  message: string;
  retry_at?: string | null;
};

export const CHAIN = ["server", "relay-secret", "allowlist", "api-key", "rate-limit"] as const;
export type ChainLink = (typeof CHAIN)[number];

// As the Health page names them (src/lib/health.ts), for "Not reached: <row> failed first."
export const LABELS: Record<ChainLink, string> = {
  server: "Our server",
  "relay-secret": "Relay secret",
  allowlist: "CallSling's allowlist",
  "api-key": "API key",
  "rate-limit": "Rate limit",
};

// What a writer found: CallSling's or the relay's answer to one request (with, after a rate-limit
// answer, when it will ask again), or why nothing was sent.
export type ChainCheck =
  | { kind: "answer"; answer: CallSlingAnswer; retryAt?: string | null }
  | { kind: "relay-missing"; reason: string }
  | { kind: "no-api-key"; reason: string };

// 1001 "HTTP Token: Access denied" (2026-10-20, #24).
const API_KEY_CODES = [1001];
// 1013 "Please try again later", then 1014 "Please try after 10 minutes" (2026-10-20, #24).
export const RATE_LIMIT_CODES = [1013, 1014];

const OK: Record<ChainLink, string> = {
  server: "Our server's relay answered.",
  "relay-secret": "The relay accepted the app.",
  allowlist: "CallSling answered our server.",
  "api-key": "CallSling accepted the API key.",
  "rate-limit": "Not limited.",
};

// The five rows' results; messages are masked of the API key and the relay secret.
export function chainResults(check: ChainCheck, secrets: string[]): HealthResult[] {
  const results = resultsOf(check);
  return results.map((result) => ({
    ...result,
    message: secrets.filter(Boolean).reduce((text, secret) => redactKey(text, secret), result.message),
  }));
}

function resultsOf(check: ChainCheck): HealthResult[] {
  switch (check.kind) {
    case "relay-missing":
      // Nothing was sent, so our server wasn't reached either.
      return [
        result("server", "not-reached", "Not reached: nothing was sent, as the relay isn't set up in Lovable."),
        ...failAt("relay-secret", check.reason).slice(1),
      ];
    case "no-api-key":
      // Nothing was sent, so the parts before the key keep their last result.
      return failAt("api-key", check.reason).slice(CHAIN.indexOf("api-key"));
    case "answer":
      break;
  }
  const { answer } = check;
  switch (answer.kind) {
    case "no-relay":
      return failAt("server", answer.reason);
    case "refused":
      return failAt("relay-secret", `Our server's relay refused the app (HTTP ${answer.status}): ${answer.reason}`);
    case "unreachable":
      return failAt("allowlist", `Our server couldn't reach CallSling: ${answer.reason}`);
    case "answered":
      break;
  }
  const parsed = parse(answer.body);
  const said = messageIn(parsed);
  const told = `CallSling answered ${answer.status}${said ? `: ${said}` : ""}`;
  const code = codeIn(parsed);
  if (answer.status === 403 && /IP is not authori[sz]ed/i.test(said ?? answer.body)) return failAt("allowlist", told);
  if (code !== null && API_KEY_CODES.includes(code)) return failAt("api-key", told);
  if (code !== null && RATE_LIMIT_CODES.includes(code)) {
    return [
      ...CHAIN.slice(0, -1).map((link) => result(link, "ok", OK[link])),
      {
        ...result("rate-limit", "warn", `CallSling's rate limit: ${said ?? `code ${code}.`}`),
        retry_at: check.retryAt ?? null,
      },
    ];
  }
  return CHAIN.map((link) => result(link, "ok", OK[link]));
}

// Our server's and the relay secret's rows from the relay's answer to a GET carrying its secret,
// which "Check now" sends instead of asking CallSling: the relay refuses a GET with 405 "Only POST
// is relayed" only after it has accepted the secret (relay/index.php).
export function relayProbeResults(answer: CallSlingAnswer, secrets: string[]): HealthResult[] {
  const results =
    answer.kind === "no-relay"
      ? failAt("server", answer.reason)
      : answer.kind === "refused" && answer.status !== 405
        ? failAt("relay-secret", `Our server's relay refused the app (HTTP ${answer.status}): ${answer.reason}`)
        : failAt("allowlist", "");
  return results.slice(0, CHAIN.indexOf("allowlist")).map((result) => ({
    ...result,
    message: secrets.filter(Boolean).reduce((text, secret) => redactKey(text, secret), result.message),
  }));
}

// The parts before `link` OK, `link` failed, and the ones after it not reached.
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

// Health's signature-key row: whether the key the webhook checks deliveries with is set in Lovable.
// Recorded by every sync run and by "Check now".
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

// CallSling's error code, under `error` or at the top of its answer.
export function codeIn(parsed: unknown): number | null {
  if (!isObject(parsed)) return null;
  const said = isObject(parsed["error"]) ? parsed["error"] : parsed;
  const code = Number(said["code"]);
  return said["code"] != null && Number.isFinite(code) ? code : null;
}

// CallSling's own message, as `message`, `error`, or `error.message`.
export function messageIn(parsed: unknown): string | null {
  if (!isObject(parsed)) return null;
  const error = parsed["error"];
  for (const said of [parsed["message"], error, isObject(error) ? error["message"] : null]) {
    if (typeof said === "string" && said.trim()) return said;
  }
  return null;
}

// CallSling's answer as JSON, a byte-order mark allowed; null if it isn't.
export function parse(body: string): unknown {
  try {
    return JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
