"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { Notice, Spinner, StatusPill } from "@/components/ui";
import { useMe, usePolling } from "@/lib/client";
import type { Booking } from "@/lib/types";
import { fmtDay, fmtTime, rupees } from "@/lib/time";
import { formatVehicle } from "@/lib/validate";

function Row({ b }: { b: Booking }) {
  const tz = b.mall.timezone;
  return (
    <Link href={`/b/${b.id}`} className="flex items-center gap-4 rounded-[var(--radius-card)] border border-kerb bg-slab p-3 pr-4 transition-colors hover:border-kerb-strong">
      <span className="asphalt grid h-12 min-w-14 place-items-center rounded-[var(--radius-control)] px-2 font-mono text-lg font-medium text-marking">{b.spot.code}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{b.mall.name}</span>
        <span className="block text-sm text-ink-soft">
          {fmtDay(b.startAt, tz)}, {fmtTime(b.startAt, tz)} to {fmtTime(b.endAt, tz)}, {formatVehicle(b.vehicleNumber)}
        </span>
      </span>
      <span className="hidden text-right sm:block">
        <StatusPill status={b.status} />
        <span className="mt-1 block font-mono text-sm text-ink-muted">{rupees(b.amountPaidPaise)}</span>
      </span>
    </Link>
  );
}

export default function MyBookings() {
  const router = useRouter();
  const { data: me } = useMe();
  const { data, error } = usePolling<{ bookings: Booking[] }>(me?.user ? "/api/bookings" : null, 30_000);
  useEffect(() => {
    if (me && !me.user) router.replace("/signin?next=/bookings");
  }, [me, router]);

  const live = data?.bookings.filter((b) => ["pending_payment", "confirmed", "arrived"].includes(b.status)) ?? [];
  const past = data?.bookings.filter((b) => !live.includes(b)) ?? [];

  return (
    <>
      <SiteHeader me={me} />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <h1 className="text-[32px] font-medium leading-[1.15]">My bookings</h1>
        {error && <Notice tone="error" className="mt-4">{error.message}</Notice>}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <h2 className="mb-3 mt-8 text-sm text-ink-muted">Upcoming and current</h2>
            {live.length ? (
              <div className="space-y-2">{live.map((b) => <Row key={b.id} b={b} />)}</div>
            ) : (
              <p className="text-ink-soft">
                Nothing booked right now.{" "}
                <a href="/places" className="font-medium text-sign">Book a bay</a>
              </p>
            )}
            {past.length > 0 && (
              <>
                <h2 className="mb-3 mt-10 text-sm text-ink-muted">Past</h2>
                <div className="space-y-2">{past.map((b) => <Row key={b.id} b={b} />)}</div>
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}
