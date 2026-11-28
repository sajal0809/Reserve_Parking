"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api, ClientError, useMe } from "@/lib/client";
import { Button, Field, Input, Notice, ParkSign, Spinner } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";

function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function SignIn() {
  const params = useSearchParams();
  const next = params.get("next") && params.get("next")!.startsWith("/") ? params.get("next")! : "/";
  const { data: me, loading } = useMe();
  const [devForm, setDevForm] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error") ? "Sign-in didn't complete. Please try again." : null);

  if (loading || !me) return <Spinner />;
  if (me.user)
    return (
      <div className="space-y-4">
        <Notice tone="ok">You&apos;re signed in as {me.user.email}.</Notice>
        <Link href={next} className="inline-flex h-10 items-center rounded-[var(--radius-control)] bg-sign px-4 font-medium text-sign-ink transition-colors hover:bg-sign-deep">
          Continue
        </Link>
      </div>
    );
  if (!me.auth.supabase && !me.auth.dev) return <Notice tone="error">Sign-in isn&apos;t set up yet. Add the Supabase keys to the environment.</Notice>;

  async function google() {
    setError(null);
    if (!me!.auth.supabase) return setDevForm(true);
    setBusy(true);
    const { supabaseBrowser } = await import("@/lib/supabase/client");
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) {
      setBusy(false);
      setError(error.message);
    }
  }

  async function devSignIn() {
    setError(null);
    setBusy(true);
    try {
      await api("/api/auth/dev", { body: { email, name } });
      window.location.href = next;
    } catch (e) {
      setError((e as ClientError).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {me.auth.dev && <Notice tone="warn">Test mode: Google sign-in is simulated, so any email works.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      {!devForm ? (
        <Button variant="secondary" size="lg" className="w-full" onClick={google} busy={busy}>
          <GoogleG /> Continue with Google
        </Button>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            devSignIn();
          }}
        >
          <Field label="Google email (simulated)">
            <Input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" required />
          </Field>
          <Field label="Name" hint="Optional">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" busy={busy}>
              Sign in
            </Button>
            <Button type="button" variant="ghost" onClick={() => setDevForm(false)}>
              Back
            </Button>
          </div>
        </form>
      )}
      <p className="text-sm text-ink-muted">You&apos;ll add your phone and vehicle number when you book</p>
    </div>
  );
}

export default function SignInPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <a href="/" className="mb-12 flex items-center gap-2">
          <ParkSign className="size-6" />
          <span className="text-base font-medium">{APP_NAME}</span>
        </a>
        <h1 className="text-[28px] font-medium leading-[1.15]">Sign in to book</h1>
        <p className="mb-8 mt-2 text-ink-soft">Your passes and bookings stay in one place</p>
        <Suspense fallback={<Spinner />}>
          <SignIn />
        </Suspense>
      </div>
    </main>
  );
}
