"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import clsx from "clsx";
import { AlertTriangle, Clock, Download, Plus } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { Directions } from "@/components/Directions";
import { PaymentRunner } from "@/components/Payment";
import { Button, Field, Notice, Sheet, Spinner, StatusPill } from "@/components/ui";
import { api, ClientError, countdown, useMe, useNow, usePolling } from "@/lib/client";
import type { Booking } from "@/lib/types";
import { fmtDay, fmtTime, rupees } from "@/lib/time";
import { formatPhone, formatVehicle } from "@/lib/validate";
import { RULES, cancelFeePercent } from "@/lib/config";


function Qr({ value, code }: { value: string; code: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(value, { margin: 1, width: 360, errorCorrectionLevel: "M", color: { dark: "#1c2126", light: "#ffffff" } }).then(setSrc);
  }, [value]);
  if (!src) return <div className="aspect-square w-full rounded-[var(--radius-control)] bg-raised" />;
  return (
    <div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={`Pass QR code for booking ${code}`} className="aspect-square w-full" />
      <a href={src} download={`parking-pass-${code}.png`} className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-sign hover:text-sign-deep">
        <Download className="size-4" aria-hidden /> Save QR to phone
      </a>
    </div>
  );
}

function Pass() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const now = useNow(1000);
  const { data, error, refresh, setData } = usePolling<{ booking: Booking }>(`/api/bookings/${id}`, 10_000);
  const [paying, setPaying] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"extend" | "cancel" | "issue" | null>(null);
  const [autoPay, setAutoPay] = useState(params.get("pay") === "1");
  const [flash, setFlash] = useState<string | null>(null);

  const b = data?.booking;

  useEffect(() => {
    if (autoPay && b?.pendingPayment && b.status === "pending_payment") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPaying(b.pendingPayment.id);
      setAutoPay(false);
      router.replace(`/b/${id}`);
    }
  }, [autoPay, b, id, router]);

  const onPaid = useCallback(async () => {
    setPaying(null);
    setFlash("Payment received");
    await refresh();
  }, [refresh]);
  const onClosePay = useCallback(() => setPaying(null), []);

  if (error) {
    if (error.status === 401) {
      router.replace(`/signin?next=/b/${id}`);
      return <Spinner />;
    }
    return <Notice tone="error">{error.message}</Notice>;
  }
  if (!b) return <Spinner label="Loading your pass" />;

  const tz = b.mall.timezone;
  const start = new Date(b.startAt).getTime();
  const end = new Date(b.endAt).getTime();
  const arriveBy = new Date(b.arriveBy).getTime();
  const isLive = ["pending_payment", "confirmed", "arrived"].includes(b.status);
  const overstay = b.status === "arrived" && now > end;
  const ext = b.pendingPayment?.kind === "extension" ? b.pendingPayment : null;
  const canCancel = b.status === "confirmed" || b.status === "pending_payment";

  let headline = "";
  let sub = "";
  if (b.status === "pending_payment") {
    headline = "Pay to confirm your bay";
    sub = `We're holding ${b.spot.code} for you for ${countdown(b.holdExpiresAt!, now)} more.`;
  } else if (b.status === "confirmed") {
    if (now < start - 15 * 60000) {
      headline = "You're booked";
      sub = `Arrive between ${fmtTime(new Date(start - 15 * 60000), tz)} and ${fmtTime(b.arriveBy, tz)}.`;
    } else {
      headline = "Head to the reserved section";
      sub = now < arriveBy ? `Show this pass within ${countdown(b.arriveBy, now)}, or the bay is released.` : "Your arrival window has closed.";
    }
  } else if (b.status === "arrived") {
    headline = overstay ? "Your booked time is over" : "You're parked";
    sub = overstay ? `It ended at ${fmtTime(b.endAt, tz)}. Add time, or head out soon so the next car can park.` : `Booked until ${fmtTime(b.endAt, tz)} (${countdown(b.endAt, now)} left).`;
  } else if (b.status === "completed") {
    headline = "Thanks for parking with us";
    sub = `You left at ${b.vacatedAt ? fmtTime(b.vacatedAt, tz) : "—"}.`;
  } else if (b.status === "cancelled") {
    headline = "Booking cancelled";
    sub = b.refunds.length ? "Your refund (after the cancellation charge) is on its way." : b.amountPaidPaise > 0 ? "Cancelled after the start time, so there was no refund." : "";
  } else if (b.status === "no_show") {
    headline = "This bay was released";
    sub = `You hadn't arrived by ${fmtTime(b.arriveBy, tz)}, so the bay went back to the pool.`;
  } else if (b.status === "expired") {
    headline = "This hold ran out";
    sub = "Payment didn't complete within 10 minutes, so the bay was released.";
  }

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <StatusPill status={overstay ? "arrived" : b.status} />
        {overstay && <span className="text-sm text-stop">Time over</span>}
        <span className="font-mono text-xs text-ink-muted">{b.code}</span>
      </div>
      <h1 className="text-[32px] font-medium leading-[1.15] sm:text-[36px]">{headline}</h1>
      {sub && <p className={clsx("mt-2 text-lg leading-7", overstay ? "text-stop" : "text-ink-soft")}>{sub.replace(/\.$/, "")}</p>}
      {flash && <Notice tone="ok" className="mt-4">{flash}</Notice>}

      {b.status === "pending_payment" && b.pendingPayment && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Button size="lg" onClick={() => setPaying(b.pendingPayment!.id)}>
            Pay {rupees(b.pendingPayment.amountPaise)}
          </Button>
          <Button size="lg" variant="secondary" onClick={() => setSheet("cancel")}>
            Cancel
          </Button>
        </div>
      )}

      {ext && (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-kerb bg-slab p-4">
          <Clock className="size-4 text-ink-muted" aria-hidden />
          <span className="flex-1 text-[15px]">
            +{ext.hours}h added until {fmtTime(b.endAt, tz)}. Pay within {countdown(ext.expiresAt, now)} to keep it.
          </span>
          <Button onClick={() => setPaying(ext.id)}>Pay {rupees(ext.amountPaise)}</Button>
          <Button
            variant="ghost"
            onClick={async () => {
              const r = await api<{ booking: Booking }>(`/api/bookings/${b.id}/extend`, { method: "DELETE" });
              setData(r);
            }}
          >
            Remove
          </Button>
        </div>
      )}

      {/* The pass */}
      <section
        aria-label="Parking pass"
        className={clsx(
          "mt-8 grid overflow-hidden rounded-[var(--radius-panel)] border border-kerb bg-slab shadow-none md:grid-cols-[1fr_272px]",
          !isLive && "opacity-80",
        )}
      >
        <div className="p-6">
          <div className="flex items-start gap-5">
            <div className="asphalt grid h-24 min-w-24 place-items-center rounded-[var(--radius-card)] px-3">
              <span className="font-mono text-4xl font-medium text-marking">{b.spot.code}</span>
            </div>
            <div className="min-w-0 pt-1">
              <div className="text-xl font-medium leading-tight">{b.mall.name}</div>
              <div className="text-ink-soft">{b.mall.sectionLabel}</div>
              <div className="mt-1 text-sm text-ink-muted">
                Row {b.spot.code.replace(/\d+$/, "")}
                {b.spot.rowName ? `, ${b.spot.rowName}` : ""}
              </div>
            </div>
          </div>
          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 text-[15px]">
            <div>
              <dt className="text-sm text-ink-muted">Date</dt>
              <dd className="font-medium">{fmtDay(b.startAt, tz)}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Time</dt>
              <dd className="font-medium">
                {fmtTime(b.startAt, tz)} to {fmtTime(b.endAt, tz)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Vehicle</dt>
              <dd className="mt-1 inline-block rounded-[4px] border border-ink px-2 font-mono text-sm font-medium">{formatVehicle(b.vehicleNumber)}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Name</dt>
              <dd className="font-medium">{b.name}</dd>
              <dd className="text-sm text-ink-soft">{formatPhone(b.phone)}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Paid</dt>
              <dd className="font-medium">
                {rupees(b.amountPaidPaise)} for {b.hours}h
              </dd>
            </div>
            {b.status === "confirmed" && (
              <div>
                <dt className="text-sm text-ink-muted">Arrive by</dt>
                <dd className="font-mono">{fmtTime(b.arriveBy, tz)}</dd>
              </div>
            )}
          </dl>
          {b.refunds.map((r, i) => (
            <Notice key={i} tone={r.status === "refunded" ? "ok" : "info"} className="mt-4">
              {r.status === "refunded" ? `${rupees(r.amountPaise)} refunded to your original payment method.` : `${rupees(r.amountPaise)} refund is being processed.`}
            </Notice>
          ))}
          {b.issueStatus && (
            <Notice tone={b.issueStatus === "open" ? "warn" : "ok"} className="mt-4">
              {b.issueStatus === "open" ? `You reported: "${b.issueNote}". The attendant has been alerted.` : `Sorted: ${b.issueResolution}`}
            </Notice>
          )}
        </div>
        <div className="ticket-edge border-t border-dashed border-kerb-strong p-6 md:border-l md:border-t-0">
          {(b.status === "confirmed" || b.status === "arrived") && b.passToken ? (
            <>
              <Qr value={`RPASS:${b.passToken}`} code={b.code} />
              <p className="mt-3 text-sm leading-5 text-ink-muted">
                Show this to the attendant. They can also type <span className="font-mono text-ink">{b.code}</span>
              </p>
            </>
          ) : (
            <div className="grid h-full min-h-40 place-items-center text-center text-sm text-ink-muted">
              {b.status === "pending_payment" ? "Your QR pass appears here once you've paid" : "This pass is no longer valid"}
            </div>
          )}
        </div>
      </section>

      {(b.status === "confirmed" || b.status === "arrived") && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setSheet("extend")} disabled={Boolean(ext)}>
            <Plus className="size-4" aria-hidden /> Add time
          </Button>
          <Button variant="secondary" onClick={() => setSheet("issue")}>
            <AlertTriangle className="size-4" aria-hidden /> Someone is in my bay
          </Button>
          {canCancel && (
            <Button variant="danger" onClick={() => setSheet("cancel")}>
              Cancel booking
            </Button>
          )}
        </div>
      )}
      {!isLive && (
        <Link href={`/m/${b.mall.slug}`} className="mt-6 inline-flex h-10 items-center rounded-[var(--radius-control)] bg-sign px-4 font-medium text-sign-ink transition-colors hover:bg-sign-deep">
          Book again at {b.mall.name}
        </Link>
      )}

      {isLive && (
        <div className="mt-6">
          <Directions mall={b.mall} open={b.status === "confirmed"} />
        </div>
      )}

      {paying && <PaymentRunner paymentId={paying} description={`Bay ${b.spot.code} at ${b.mall.name}`} onPaid={onPaid} onClose={onClosePay} />}
      {sheet === "extend" && <ExtendSheet b={b} onClose={() => setSheet(null)} onDone={(nb) => { setData({ booking: nb }); setSheet(null); if (nb.pendingPayment) setPaying(nb.pendingPayment.id); }} />}
      {sheet === "cancel" && <CancelSheet b={b} now={now} onClose={() => setSheet(null)} onDone={(nb) => { setData({ booking: nb }); setSheet(null); }} />}
      {sheet === "issue" && <IssueSheet b={b} onClose={() => setSheet(null)} onDone={(nb) => { setData({ booking: nb }); setSheet(null); }} />}
    </main>
  );
}

function ExtendSheet({ b, onClose, onDone }: { b: Booking; onClose: () => void; onDone: (b: Booking) => void }) {
  const [hours, setHours] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const newEnd = new Date(new Date(b.endAt).getTime() + hours * 3600000);
  return (
    <Sheet open title="Add more time" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-ink-soft">Currently booked until {fmtTime(b.endAt, b.mall.timezone)}.</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Hours to add">
          {[1, 2, 3, 4].map((h) => (
            <button
              key={h}
              role="radio"
              aria-checked={hours === h}
              onClick={() => setHours(h)}
              className={clsx(
                "h-10 rounded-[var(--radius-control)] border px-4 font-mono text-sm transition-colors",
                hours === h ? "border-sign bg-sign-wash font-medium text-sign-deep" : "border-kerb-strong bg-slab text-ink-soft hover:text-ink",
              )}
            >
              +{h}h
            </button>
          ))}
        </div>
        <div className="flex items-baseline justify-between border-t border-kerb pt-4">
          <span className="text-ink-soft">New end time {fmtTime(newEnd, b.mall.timezone)}</span>
          <span className="font-mono text-2xl font-medium">{rupees(hours * b.mall.ratePaisePerHour)}</span>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <Button
          size="lg"
          className="w-full"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const { booking } = await api<{ booking: Booking }>(`/api/bookings/${b.id}/extend`, { body: { hours } });
              onDone(booking);
            } catch (e) {
              setError((e as ClientError).message);
              setBusy(false);
            }
          }}
        >
          Continue to pay {rupees(hours * b.mall.ratePaisePerHour)}
        </Button>
      </div>
    </Sheet>
  );
}

function CancelSheet({ b, now, onClose, onDone }: { b: Booking; now: number; onClose: () => void; onDone: (b: Booking) => void }) {
  const fee = cancelFeePercent(new Date(b.startAt).getTime(), now);
  const back = Math.floor((b.amountPaidPaise * (100 - fee)) / 100);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet open title="Cancel this booking?" onClose={onClose}>
      <div className="space-y-4">
        <p>
          Bay {b.spot.code} at {b.mall.name}, {fmtDay(b.startAt, b.mall.timezone)} from {fmtTime(b.startAt, b.mall.timezone)}.
        </p>
        {b.status === "pending_payment" ? (
          <Notice>You haven&apos;t paid yet, so nothing is charged.</Notice>
        ) : fee >= 100 ? (
          <Notice tone="warn">
            Your start time has passed, so there&apos;s <b>no refund</b>. Cancelling frees the bay for someone else.
          </Notice>
        ) : (
          <Notice tone="warn">
            You paid {rupees(b.amountPaidPaise)}. The cancellation charge is {fee}%
            {fee === RULES.lateCancelFeePercent ? ` because it's within ${RULES.lateCancelWindowMin / 60} hour of your start time` : ""}, so you&apos;ll get{" "}
            <b>{rupees(back)}</b> back to your original payment method.
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex gap-2">
          <Button
            variant="danger"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const { booking } = await api<{ booking: Booking }>(`/api/bookings/${b.id}/cancel`, { body: {} });
                onDone(booking);
              } catch (e) {
                setError((e as ClientError).message);
                setBusy(false);
              }
            }}
          >
            Cancel booking
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Keep it
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function IssueSheet({ b, onClose, onDone }: { b: Booking; onClose: () => void; onDone: (b: Booking) => void }) {
  const [note, setNote] = useState("Someone else is parked in my bay.");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet open title="Tell the attendant" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-ink-soft">They&apos;ll see this right away and can move you to another free bay.</p>
        <Field label="What's wrong?">
          <textarea
            className="min-h-24 w-full rounded-[var(--radius-control)] border border-kerb-strong bg-slab p-3 text-[15px] focus:border-sign focus:outline-none"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
          />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const { booking } = await api<{ booking: Booking }>(`/api/bookings/${b.id}/issue`, { body: { note } });
              onDone(booking);
            } catch (e) {
              setError((e as ClientError).message);
              setBusy(false);
            }
          }}
        >
          Send to attendant
        </Button>
      </div>
    </Sheet>
  );
}

export default function Page() {
  const { data: me } = useMe();
  return (
    <>
      <SiteHeader me={me} />
      <Suspense fallback={<Spinner />}>
        <Pass />
      </Suspense>
    </>
  );
}
