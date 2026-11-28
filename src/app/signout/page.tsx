"use client";
import { useEffect } from "react";
import { useMe } from "@/lib/client";
import { signOut } from "@/components/SiteHeader";
import { Spinner } from "@/components/ui";

/** Signs out (Google session or the local test session), then goes back to the home page. */
export default function SignOutPage() {
  const { data: me } = useMe();
  useEffect(() => {
    if (!me) return;
    signOut(me)
      .catch(() => {})
      .finally(() => {
        window.location.replace("/");
      });
  }, [me]);
  return (
    <main className="grid min-h-dvh place-items-center">
      <Spinner label="Signing out" />
    </main>
  );
}
