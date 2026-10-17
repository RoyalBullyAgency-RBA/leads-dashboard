// Sign-in state for the browser. The session lives in the browser (Supabase keeps it in
// localStorage), so routes that read it run with SSR off.
import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export async function currentSession(): Promise<Session | null> {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export function useSession(initial: Session | null): Session | null {
  const [session, setSession] = useState(initial);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

export function displayName(session: Session): string {
  const meta = session.user.user_metadata as { full_name?: unknown };
  if (typeof meta.full_name === "string" && meta.full_name.trim()) return meta.full_name.trim();
  const local = (session.user.email ?? "").split("@")[0] ?? "";
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : "Signed in";
}
