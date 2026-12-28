import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { showError } from "@/lib/show-error";

// Revocation and redemption can happen in another browser. Always read the
// server's decision again when returning to an open team or invitation tab.
export function useInviteRefresh() {
  const router = useRouter();
  useEffect(() => {
    function refresh() {
      if (document.visibilityState === "visible") void router.invalidate().catch(showError);
    }
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [router]);
}
