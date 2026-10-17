// The entry page: sign in or create an account. Layout is the accepted prototype, round 3 of
// variant A (prototype/first-pages at 3058578). Anyone can create an account (Stefan,
// 2026-10-17); new accounts go straight in, with no email confirmation.
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/auth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async () => {
    if (await currentSession()) throw redirect({ to: "/dashboard" });
  },
  head: () => ({ meta: [{ title: "Sign in · Leads Dashboard" }] }),
  component: EntryPage,
});

type Mode = "signin" | "signup";

function EntryPage() {
  const [mode, setMode] = useState<Mode>("signin");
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
            A record of everything that reaches our clients, grouped the way CallSling groups it.
          </p>
          <ul className="mt-10 space-y-3 text-sm text-white/80">
            {[
              "Every call and text, by campaign",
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
          <div className="mb-8 flex rounded-lg bg-zinc-100 p-1 text-sm font-medium" role="tablist">
            {(["signin", "signup"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  "flex-1 rounded-md py-2 transition",
                  mode === m
                    ? "bg-white text-zinc-900 shadow-sm"
                    : "text-zinc-500 hover:text-zinc-800",
                )}
              >
                {m === "signin" ? "Sign in" : "Create account"}
              </button>
            ))}
          </div>
          <AuthForm key={mode} mode={mode} />
        </div>
      </main>
    </div>
  );
}

function AuthForm({ mode }: { mode: Mode }) {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result =
      mode === "signin"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: { data: fullName.trim() ? { full_name: fullName.trim() } : {} },
          });
    setBusy(false);
    if (result.error) return setError(authErrorMessage(result.error));
    if (!result.data.session)
      return setError("Your account was created but couldn't be signed in. Try signing in.");
    await navigate({ to: "/dashboard" });
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-zinc-900">
          {mode === "signin" ? "Welcome back" : "Create your account"}
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          {mode === "signin"
            ? "Sign in to see the calls and texts."
            : "Takes a minute. You'll go straight in."}
        </p>
      </div>
      {mode === "signup" && (
        <div className="space-y-2">
          <Label htmlFor="full-name">Full name</Label>
          <Input
            id="full-name"
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Jamie Smith"
            className="h-11"
          />
        </div>
      )}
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
          minLength={mode === "signup" ? 8 : undefined}
          autoComplete={mode === "signin" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === "signup" ? "At least 8 characters" : "••••••••"}
          className="h-11"
        />
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <Button
        type="submit"
        disabled={busy}
        className="h-11 w-full bg-zinc-950 text-white hover:bg-zinc-800"
      >
        {busy ? "One moment…" : mode === "signin" ? "Sign in" : "Create account"}
      </Button>
    </form>
  );
}

function authErrorMessage(error: { code?: string | undefined; message: string }): string {
  switch (error.code) {
    case "invalid_credentials":
      return "That email and password don't match an account.";
    case "user_already_exists":
    case "email_exists":
      return "There's already an account with that email. Sign in instead.";
    case "weak_password":
      return "That password is too weak or has appeared in a data breach. Choose another.";
    default:
      return error.message;
  }
}
