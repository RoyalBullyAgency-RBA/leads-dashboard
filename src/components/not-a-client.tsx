// A Client's view or config page at an address that matches no Client, a mistyped link say (#28,
// #29).
import { Link } from "@tanstack/react-router";

export function NotAClient() {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-zinc-200 bg-white p-8">
      <h2 className="text-lg font-semibold tracking-tight">No such Client</h2>
      <p className="mt-1 text-sm text-zinc-500">This address doesn't match a Client.</p>
      <Link
        to="/clients"
        className="mt-6 inline-flex rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
      >
        See every Client
      </Link>
    </div>
  );
}
