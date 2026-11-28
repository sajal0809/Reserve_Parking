"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { APP_NAME } from "@/lib/brand";
import { ParkSign } from "./ui";
import type { Me } from "@/lib/client";
import { api } from "@/lib/client";

export async function signOut(me: Me | null) {
  if (me?.auth.supabase) {
    const { supabaseBrowser } = await import("@/lib/supabase/client");
    await supabaseBrowser().auth.signOut();
  } else {
    await api("/api/auth/dev", { method: "DELETE" });
  }
}

/** The name we greet someone by: their booking name, else their Google name, else their email before the @. */
export function displayName(me: Me | null) {
  const u = me?.user;
  if (!u) return null;
  const full = me?.profile?.name || u.name || (u.email ? u.email.split("@")[0] : null) || "";
  return full.split(" ")[0] || null;
}

export function SiteHeader({ me, operator }: { me: Me | null; operator?: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const [busy, setBusy] = useState(false);
  const user = me?.user;
  return (
    <header className="border-b border-kerb bg-slab">
      <div className={`mx-auto flex h-14 items-center gap-4 px-4 sm:px-6 ${operator ? "max-w-[1440px]" : "max-w-6xl"}`}>
        {/* "/" is the static landing page, so it gets a full page load (<a>, not <Link>) */}
        <a href={operator ? "/operator" : "/"} className="flex min-w-0 items-center gap-2">
          <ParkSign className="size-5" />
          <span className="whitespace-nowrap text-base font-medium">{APP_NAME}</span>
          {operator && <span className="ml-1 font-mono text-xs text-ink-muted">operator</span>}
        </a>
        <nav className="ml-auto flex items-center gap-1 whitespace-nowrap text-sm">
          {!operator && user && (
            <Link href="/bookings" className="rounded-[var(--radius-control)] px-3 py-2 text-ink-soft transition-colors hover:bg-raised hover:text-ink">
              My bookings
            </Link>
          )}
          {user?.isOperator && !operator && (
            <Link href="/operator" className="rounded-[var(--radius-control)] px-3 py-2 text-ink-soft transition-colors hover:bg-raised hover:text-ink">
              Operator
            </Link>
          )}
          {operator && (
            <a href="/" className="rounded-[var(--radius-control)] px-3 py-2 text-ink-soft transition-colors hover:bg-raised hover:text-ink">
              Customer site
            </a>
          )}
          {user && (
            <span className="ml-2 hidden items-center gap-2 pr-1 text-ink sm:inline-flex" title={user.email ?? ""}>
              <span className="grid size-7 place-items-center rounded-full bg-raised font-mono text-xs uppercase text-ink-soft" aria-hidden>
                {(displayName(me) ?? "?").slice(0, 1)}
              </span>
              {displayName(me)}
            </span>
          )}
          {user ? (
            <button
              className="rounded-[var(--radius-control)] px-3 py-2 text-ink-soft transition-colors hover:bg-raised hover:text-ink disabled:opacity-50"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await signOut(me).catch(() => {});
                window.location.href = operator ? "/operator" : "/";
              }}
              title={user.email ?? ""}
            >
              Sign out
            </button>
          ) : (
            me && (
              <button className="ml-1 h-8 rounded-[var(--radius-control)] bg-sign px-3 font-medium text-sign-ink transition-colors hover:bg-sign-deep" onClick={() => router.push(`/signin?next=${encodeURIComponent(path)}`)}>
                Sign in
              </button>
            )
          )}
        </nav>
      </div>
    </header>
  );
}
