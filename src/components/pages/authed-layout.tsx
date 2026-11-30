import { Outlet, getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/auth";
import { forgetStaffCheck } from "@/lib/staff";

const route = getRouteApi("/_authed");

export function AuthedLayout() {
  const navigate = useNavigate();
  const context = route.useRouteContext();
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
    forgetStaffCheck();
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
