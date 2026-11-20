// The entry page: sign in with a password, or with a link emailed to you. Layout is the accepted
// prototype, round 3 of variant A (prototype/first-pages at 3058578). There is no sign-up (#241):
// staff add people on the Staff page, and only accounts on the staff list see anything.
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/auth";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async () => {
    if (await currentSession()) throw redirect({ to: "/clients" });
  },
  head: () => ({ meta: [{ title: "Sign in · Leads Dashboard" }] }),
  component: EntryPage,
});

function EntryPage() {
  return (
    <div className="grid min-h-screen bg-white text-zinc-900 lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-zinc-950 p-12 text-white xl:p-16 lg:flex lg:flex-col">
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage: "radial-gradient(ellipse at 70% 20%, black, transparent 65%)",
          }}
        />
        <div
          aria-hidden
          className="absolute -right-40 -top-40 size-[32rem] rounded-full bg-white/[0.06] blur-3xl"
        />
        <div className="relative flex items-center gap-3">
          <BrandMark className="bg-white text-zinc-950" />
          <span className="text-lg font-semibold tracking-tight">Leads Dashboard</span>
        </div>
        <div className="relative mt-auto max-w-lg">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl xl:leading-[1.1]">
            Every client's calls, texts and forms, in one place.
          </h1>
          <p className="mt-5 text-base text-white/60 xl:text-lg">
            A record of everything that reaches our clients, Client by Client.
          </p>
          <ul className="mt-10 space-y-3 text-sm text-white/80">
            {[
              "Every call and text, by Client",
              "Nothing hidden, junk included",
              "Recordings next to every call",
            ].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-white/40" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-16 text-xs text-white/40">Internal tool</p>
      </aside>

      <main className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <BrandMark />
            <span className="text-lg font-semibold tracking-tight">Leads Dashboard</span>
          </div>
          <SignInForm />
        </div>
      </main>
    </div>
  );
}

// One email box for both ways in: the password signs in on the spot, the link button emails a
// link to an account that already exists, and never makes one.
function SignInForm() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"password" | "link" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);

  async function signIn(e: FormEvent) {
    e.preventDefault();
    setBusy("password");
    setError(null);
    setLinkSentTo(null);
    const result = await supabase.auth.signInWithPassword({ email, password });
    setBusy(null);
    if (result.error) return setError(authErrorMessage(result.error));
    await navigate({ to: "/clients" });
  }

  async function emailLink() {
    setError(null);
    setLinkSentTo(null);
    const typed = email.trim();
    if (!typed) return setError("Type your email first.");
    setBusy("link");
    const result = await supabase.auth.signInWithOtp({
      email: typed,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    });
    setBusy(null);
    if (result.error) return setError(authErrorMessage(result.error));
    setLinkSentTo(typed);
  }

  return (
    <form className="space-y-5" onSubmit={signIn}>
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-zinc-900">Sign in</h2>
        <p className="mt-1 text-sm text-zinc-500">
          For Royal Bully staff. A staff member adds you; there's no sign-up.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="h-11"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          className="h-11"
        />
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {linkSentTo && (
        <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          A sign-in link is on its way to {linkSentTo}. Open it on this device.
        </p>
      )}
      <Button
        type="submit"
        disabled={busy !== null}
        className="h-11 w-full bg-zinc-950 text-white hover:bg-zinc-800"
      >
        {busy === "password" ? "One moment…" : "Sign in"}
      </Button>
      <div className="flex items-center gap-3 text-xs text-zinc-400">
        <span className="h-px flex-1 bg-zinc-200" />
        or, without a password
        <span className="h-px flex-1 bg-zinc-200" />
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={busy !== null}
        onClick={() => void emailLink()}
        className="h-11 w-full"
      >
        {busy === "link" ? "Sending…" : "Email me a sign-in link"}
      </Button>
    </form>
  );
}

function authErrorMessage(error: { code?: string | undefined; message: string }): string {
  switch (error.code) {
    case "invalid_credentials":
      return "That email and password don't match an account.";
    // An email with no account, when a link is asked for: no account is made.
    case "otp_disabled":
    case "user_not_found":
      return "There's no account with that email. Ask a Royal Bully staff member to add you.";
    // An account whose invite was never accepted: with sign-up closed, Auth sends such an account
    // through sign-up when a link is asked for, and refuses it (#241).
    case "signup_disabled":
      return "That email has an invite that hasn't been accepted yet. Open the link in your invite email, or ask a Royal Bully staff member to send it again from the Staff page.";
    case "over_email_send_rate_limit":
      return "Too many links asked for just now. Wait a minute and try again.";
    default:
      return error.message;
  }
}
