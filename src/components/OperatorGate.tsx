"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useMe, type Me } from "@/lib/client";
import { SiteHeader, signOut } from "./SiteHeader";
import { Button, Notice, ParkSign, Spinner } from "./ui";

/** Only operator accounts (OPERATOR_EMAILS / OPERATOR_PHONES) get past this. */
export function OperatorGate({ children }: { children: (me: Me) => ReactNode }) {
  const { data: me, error } = useMe();
  const path = usePathname();
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!me) return <Spinner />;
  if (!me.user || !me.user.isOperator) {
    return (
      <main className="grid min-h-dvh place-items-center px-4">
        <div className="w-full max-w-sm">
          <div className="mb-12 flex items-center gap-2">
            <ParkSign className="size-6" />
            <span className="font-mono text-xs text-ink-muted">operator</span>
          </div>
          <h1 className="text-[28px] font-medium leading-[1.15]">Operator sign-in</h1>
          {me.user ? (
            <>
              <Notice tone="error" className="mt-4">
                {me.user.email} isn&apos;t on the operator list. Sign in with the operator Google account.
              </Notice>
              <Button
                className="mt-4"
                variant="secondary"
                onClick={async () => {
                  await signOut(me);
                  window.location.href = `/signin?next=${encodeURIComponent(path)}`;
                }}
              >
                Switch account
              </Button>
            </>
          ) : (
            <>
              <p className="mt-2 text-ink-soft">Use the Google account registered as an operator</p>
              <Link
                href={`/signin?next=${encodeURIComponent(path)}`}
                className="mt-8 inline-flex h-10 items-center rounded-[var(--radius-control)] bg-sign px-4 font-medium text-sign-ink transition-colors hover:bg-sign-deep"
              >
                Sign in
              </Link>
            </>
          )}
        </div>
      </main>
    );
  }
  return (
    <>
      <SiteHeader me={me} operator />
      {children(me)}
    </>
  );
}
