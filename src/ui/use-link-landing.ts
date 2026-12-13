import { useEffect } from "react";
import { toast } from "sonner";

import { showError } from "@/lib/show-error";

// Pages that read the link's session themselves, and take it off the address as they do.
const OPENS_ITS_OWN_LINK = new Set(["/reset-password"]);

/**
 * What the auth server put after the # of the address an email's link sent the browser to: a
 * session, or why the link didn't work. Whatever page the browser ends on, signed in or not, it
 * comes off the address the moment the app starts, so the session's tokens are left in no address
 * bar, history or shared link, and what the link said is shown.
 */
export function useLinkLanding() {
  useEffect(() => {
    const { hash, pathname, search } = window.location;
    if (hash === "" || OPENS_ITS_OWN_LINK.has(pathname)) return;
    const said = new URLSearchParams(hash.slice(1));
    const fromAuth = [
      "access_token",
      "refresh_token",
      "error",
      "error_description",
      "message",
    ].some((key) => said.has(key));
    if (!fromAuth) return;
    window.history.replaceState(window.history.state, "", pathname + search);
    const failed = said.get("error_description");
    if (failed) showError(failed);
    const message = said.get("message");
    if (message) toast(message);
  }, []);
}
