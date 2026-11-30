// The session lives in localStorage, so routes that read it run with SSR off.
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
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, []);
  return session;
}

export function displayName(session: Session): string {
  const metaName: unknown = session.user.user_metadata["full_name"];
  const fullName = typeof metaName === "string" ? metaName.trim() : "";
  if (fullName !== "") return fullName;
  const local = (session.user.email ?? "").split("@")[0] ?? "";
  return local !== "" ? local.charAt(0).toUpperCase() + local.slice(1) : "Signed in";
}
