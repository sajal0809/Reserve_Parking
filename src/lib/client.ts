"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AppUser } from "./auth";

export class ClientError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

export async function api<T>(url: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
      headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: init?.signal ?? AbortSignal.timeout(15000),
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ClientError(0, "OFFLINE", "Can't reach the server. Check your connection and try again.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (json as { error?: { code: string; message: string } }).error;
    const { code, message, ...extra } = err ?? { code: "HTTP_" + res.status, message: "Something went wrong." };
    throw new ClientError(res.status, code, message, extra);
  }
  return json as T;
}

export type Me = {
  user: AppUser | null;
  profile: { name: string | null; phone: string | null; vehicleNumber: string | null } | null;
  auth: { supabase: boolean; dev: boolean };
  payments: "razorpay" | "mock";
};

/** Fetch + optional polling that pauses when the tab is hidden and refreshes on focus/online. */
export function usePolling<T>(url: string | null, intervalMs: number | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const [loading, setLoading] = useState(Boolean(url));
  const epoch = useRef(0);

  const refresh = useCallback(async () => {
    if (!url) return;
    const mine = ++epoch.current;
    try {
      const d = await api<T>(url);
      if (mine === epoch.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (mine === epoch.current && (e as Error).name !== "AbortError") setError(e as ClientError);
    } finally {
      if (mine === epoch.current) setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    if (!url) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    refresh();
    const onWake = () => document.visibilityState === "visible" && refresh();
    window.addEventListener("focus", onWake);
    window.addEventListener("online", onWake);
    document.addEventListener("visibilitychange", onWake);
    const t = intervalMs ? setInterval(() => document.visibilityState === "visible" && refresh(), intervalMs) : null;
    return () => {
      window.removeEventListener("focus", onWake);
      window.removeEventListener("online", onWake);
      document.removeEventListener("visibilitychange", onWake);
      if (t) clearInterval(t);
    };
  }, [url, intervalMs, refresh]);

  return { data, error, loading, refresh, setData };
}

export function useMe() {
  return usePolling<Me>("/api/me", null);
}

/** Ticks every `ms` so countdowns re-render. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function countdown(toIso: string, now: number) {
  const s = Math.max(0, Math.floor((new Date(toIso).getTime() - now) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}
