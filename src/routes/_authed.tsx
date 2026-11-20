// Every page under this layout needs a signed-in user on the staff list (#241); anyone not signed
// in goes to the entry page, and an account not on the list is told so. Row-level security enforces
// the same thing on the data itself.
import { Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { currentSession, useSession } from "@/lib/auth";
import { isStaff } from "@/lib/staff";

// Asked once per account, not on every page change; the database checks every request anyway.
let known: { userId: string; staff: boolean } | null = null;

async function staffCheck(userId: string): Promise<boolean> {
  if (known?.userId !== userId) known = { userId, staff: await isStaff() };
  return known.staff;
}

export const Route = createFileRoute("/_authed")({
  ssr: false,
  beforeLoad: async () => {
    const session = await currentSession();
    if (!session) throw redirect({ to: "/" });
    return { session, staff: await staffCheck(session.user.id) };
  },
  component: AuthedLayout,
});

function AuthedLayout() {
  const navigate = useNavigate();
  const context = Route.useRouteContext();
  const session = useSession(context.session);
  useEffect(() => {
    if (!session) void navigate({ to: "/" });
  }, [session, navigate]);
  if (!session) return null;
  return context.staff ? <Outlet /> : <NotStaff email={session.user.email ?? "this account"} />;
}

function NotStaff({ email }: { email: string }) {
  const navigate = useNavigate();
  async function signOut() {
    known = null;
    await supabase.auth.signOut({ scope: "local" });
    await navigate({ to: "/" });
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-6 text-zinc-900">
      <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-8">
        <BrandMark />
        <h1 className="mt-6 text-lg font-semibold tracking-tight">Not on the staff list</h1>
        <p className="mt-2 text-sm text-zinc-600">
          You're signed in as <span className="font-medium text-zinc-900">{email}</span>, which
          isn't on Royal Bully's staff list. A staff member can add you on the Staff page.
        </p>
        <Button
          type="button"
          onClick={() => void signOut()}
          className="mt-6 bg-zinc-950 text-white hover:bg-zinc-800"
        >
          Sign out
        </Button>
      </div>
    </main>
  );
}
