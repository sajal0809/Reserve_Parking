"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Search } from "lucide-react";
import clsx from "clsx";
import { SiteHeader } from "@/components/SiteHeader";
import { Input, Notice, Spinner } from "@/components/ui";
import { useMe, usePolling } from "@/lib/client";
import { rupees } from "@/lib/time";
import type { Mall } from "@/lib/types";

type Place = Mall & { spotCount: number };

function Places() {
  const params = useSearchParams();
  const { data: me } = useMe();
  const { data, error } = usePolling<{ malls: Place[] }>("/api/malls", null);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [city, setCity] = useState(params.get("city") ?? "");

  const malls = useMemo(() => data?.malls ?? [], [data]);
  const cities = useMemo(() => [...new Set(malls.map((m) => m.city).filter(Boolean))].sort(), [malls]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = malls.filter((m) => {
    if (city && m.city !== city) return false;
    const text = `${m.name} ${m.area} ${m.city} ${m.address}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });

  return (
    <>
      <SiteHeader me={me} />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <h1 className="text-[32px] font-medium leading-[1.15]">Find a place to park</h1>
        <p className="mt-2 text-ink-soft">Search by mall, area or city, then pick a time and a bay.</p>

        <form role="search" className="relative mt-6" onSubmit={(e) => e.preventDefault()}>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <Input
            type="search"
            aria-label="Search places"
            placeholder="Try Saket, Gurugram or DLF"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-12 pl-9 text-base"
            autoFocus
          />
        </form>

        {cities.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by city">
            {["", ...cities].map((c) => (
              <button
                key={c || "all"}
                type="button"
                aria-pressed={city === c}
                onClick={() => setCity(c)}
                className={clsx(
                  "h-8 rounded-full border px-3 text-sm transition-colors",
                  city === c ? "border-sign bg-sign text-sign-ink" : "border-kerb-strong text-ink-soft hover:text-ink",
                )}
              >
                {c || "All cities"}
              </button>
            ))}
          </div>
        )}

        {error && <Notice tone="error" className="mt-6">{error.message}</Notice>}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <p className="mb-3 mt-6 text-sm text-ink-muted" aria-live="polite">
              {shown.length} {shown.length === 1 ? "place" : "places"}
            </p>
            {shown.length ? (
              <ul className="space-y-2">
                {shown.map((m) => (
                  <li key={m.id}>
                    <Link
                      href={`/m/${m.slug}`}
                      className="flex items-center gap-4 rounded-[var(--radius-card)] border border-kerb bg-slab p-4 transition-colors hover:border-kerb-strong"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{m.name}</span>
                        <span className="block text-sm text-ink-soft">{[m.area, m.city].filter(Boolean).join(", ")}</span>
                      </span>
                      <span className="text-right text-sm">
                        <span className="block font-mono text-ink">{rupees(m.ratePaisePerHour)}/hr</span>
                        <span className="block text-ink-muted">{m.spotCount} bays</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-soft">
                No places match{q ? ` "${q}"` : ""}{city ? ` in ${city}` : ""}.{" "}
                {city ? "Try another search, or choose All cities." : "Try an area like Saket or a city like Gurugram."}
              </p>
            )}
          </>
        )}
      </main>
    </>
  );
}

export default function PlacesPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Places />
    </Suspense>
  );
}
