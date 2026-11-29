// lovable.js sets these hooks on window, and only inside the editor preview. Nothing types them, so
// each is called only once it is there and is a function.
function callHook(owner: unknown, name: string, ...args: unknown[]): void {
  if (typeof owner !== "object" || owner === null) return;
  const hook: unknown = Reflect.get(owner, name);
  if (typeof hook === "function") Reflect.apply(hook, owner, args);
}

export function reportLovableError(error: unknown, context: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  callHook(
    Reflect.get(window, "__lovableEvents"),
    "captureException",
    error,
    {
      source: "react_error_boundary",
      route: window.location.pathname,
      ...context,
    },
    {
      mechanism: "react_error_boundary",
      handled: false,
      severity: "error",
    },
  );
  // Prod React does not rethrow boundary-caught errors to window.onerror, so the
  // editor's telemetry never sees them. Forward to lovable.js's reporting hook,
  // which is present only inside the editor preview.
  const stack = error instanceof Error ? error.stack : undefined;
  callHook(window, "__lovableReportRuntimeError", {
    message: describeThrown(error),
    ...(stack !== undefined && { stack }),
    filename: window.location.pathname,
  });
}

const MAX_SERIALIZED_LENGTH = 2000;

// Loaders and server fns throw raw Responses and plain objects (a Supabase `{ message, code,
// details }`), which String() reduces to "[object...]".
// JSON.stringify answers undefined for undefined, a function or a symbol, which its type leaves out.
const stringify: (value: unknown) => string | undefined = JSON.stringify;

function describeThrown(error: unknown): string {
  if (error instanceof Response) {
    return `Response ${String(error.status)}${error.url === "" ? "" : ` at ${error.url}`}`;
  }
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  const message =
    typeof error === "object" && error !== null && "message" in error ? error.message : undefined;
  if (typeof message === "string" && message.length > 0) return message;
  try {
    return stringify(error)?.slice(0, MAX_SERIALIZED_LENGTH) ?? String(error);
  } catch {
    return String(error);
  }
}
