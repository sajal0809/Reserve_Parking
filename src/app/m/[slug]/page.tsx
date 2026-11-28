"use client";
import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { Bike, Car, ChevronLeft, Minus, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { ParkingMap, MapLegend, type MapBay } from "@/components/ParkingMap";
import { Directions } from "@/components/Directions";
import { Button, Field, Input, Notice, Sheet, Spinner } from "@/components/ui";
import { api, ClientError, useMe, useNow, usePolling } from "@/lib/client";
import type { Booking, Mall, Spot, SpotAvailability } from "@/lib/types";
import { addDays, fmtDay, fmtTime, localDate, localMinute, rupees, zonedToUtc } from "@/lib/time";
import { formatVehicle, normalizeName, normalizePhone, normalizeVehicle } from "@/lib/validate";

type MallData = { mall: Mall; spots: Spot[]; rules: { slotStepMin: number; bookAheadDays: number; paymentHoldMin: number; noShowGraceMin: number; lateCancelWindowMin: number; lateCancelFeePercent: number; earlyCancelFeePercent: number } };

function dayOptions(mall: Mall, now: number, days: number) {
  const today = localDate(new Date(now), mall.timezone);
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(today, i);
    const label = i === 0 ? "Today" : i === 1 ? "Tomorrow" : fmtDay(zonedToUtc(d, 720, mall.timezone), mall.timezone);
    return { date: d, label };
  });
}

function startOptions(mall: Mall, date: string, now: number, step: number) {
  const out: { key: string; label: string }[] = [];
  const today = localDate(new Date(now), mall.timezone);
  if (date === today) {
    const m = localMinute(new Date(now), mall.timezone);
    if (m >= mall.openMinute && m <= mall.closeMinute - 60) out.push({ key: "now", label: "Now" });
  }
  for (let m = mall.openMinute; m <= mall.closeMinute - 60; m += step) {
    const t = zonedToUtc(date, m, mall.timezone);
    if (t.getTime() > now) out.push({ key: t.toISOString(), label: fmtTime(t, mall.timezone) });
  }
  return out;
}

function MallBooking() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const params = useSearchParams();
  const { data: me } = useMe();
  const now = useNow(30_000);
  const { data, error } = usePolling<MallData>(`/api/malls/${slug}`, null);
  const mine = usePolling<{ bookings: Booking[] }>(me?.user ? "/api/bookings" : null, 30_000);

  const [vehicle, setVehicle] = useState<"car" | "bike">((params.get("type") as "car" | "bike") ?? "car");
  const [date, setDate] = useState<string | null>(params.get("date"));
  const [startKey, setStartKey] = useState<string | null>(params.get("start"));
  const [hours, setHours] = useState<number>(Number(params.get("hours")) || 2);
  const [selected, setSelected] = useState<string | null>(params.get("spot"));
  const [checkout, setCheckout] = useState(false);

  const mall = data?.mall;
  const days = useMemo(() => (mall && data ? dayOptions(mall, now, data.rules.bookAheadDays) : []), [mall, data, now]);
  // Default to today, or tomorrow when today has no start times left.
  const todayHasTimes = mall && data && days[0] ? startOptions(mall, days[0].date, now, data.rules.slotStepMin).length > 0 : true;
  const day = date ?? (todayHasTimes ? days[0]?.date : days[1]?.date) ?? null;
  const starts = useMemo(() => (mall && day && data ? startOptions(mall, day, now, data.rules.slotStepMin) : []), [mall, day, now, data]);
  // Fall back to the first open start (e.g. late in the day, move to tomorrow).
  const start = starts.find((s) => s.key === startKey) ?? starts[0] ?? null;

  const startIso = start ? (start.key === "now" ? new Date(Math.floor(now / 60000) * 60000).toISOString() : start.key) : null;
  const maxHours = mall && startIso ? Math.max(1, Math.min(mall.maxHours, Math.floor((zonedToUtc(day!, mall.closeMinute, mall.timezone).getTime() - new Date(startIso).getTime()) / 3600000))) : 1;
  const h = Math.min(hours, maxHours);

  const avail = usePolling<{ spots: SpotAvailability[]; checkedAt: string }>(
    mall && startIso ? `/api/malls/${slug}/availability?start=${encodeURIComponent(startIso)}&hours=${h}` : null,
    10_000,
  );

  const spots = avail.data?.spots ?? data?.spots.map((s) => ({ ...s, state: s.blocked ? "blocked" : "free", busy: [] }) as SpotAvailability) ?? [];
  const short = (iso: string) => fmtTime(iso, mall!.timezone).replace(":00", "").replace(" ", "");
  const sel = spots.find((s) => s.id === selected) ?? null;
  const selUnavailable = sel && sel.state !== "free";

  const bays: MapBay[] = spots.map((s) => {
    const wrongType = s.vehicleType !== vehicle;
    const tone = s.id === selected && s.state === "free" ? "selected" : s.state === "free" ? "free" : s.state === "mine" ? "mine" : s.state === "blocked" ? "blocked" : "taken";
    return {
      ...s,
      tone,
      caption:
        s.state === "mine"
          ? "Yours"
          : s.state === "blocked"
            ? "Closed"
            : s.state === "taken" && s.busy[0]
              ? `${short(s.busy[0].startAt)}–${short(s.busy[s.busy.length - 1].endAt)}`
              : undefined,
      disabled: wrongType || s.state !== "free",
      dim: wrongType,
      label: `Bay ${s.code}, ${s.state === "free" ? "available" : s.state === "mine" ? "your booking" : s.state === "blocked" ? "closed" : "booked"}${wrongType ? `, ${s.vehicleType} bay` : ""}`,
    };
  });
  const freeCount = spots.filter((s) => s.state === "free" && s.vehicleType === vehicle).length;
  const typeCount = spots.filter((s) => s.vehicleType === vehicle).length;
  const hasBikes = spots.some((s) => s.vehicleType === "bike");
  const liveHere = mine.data?.bookings.filter((b) => b.mall.slug === slug && ["pending_payment", "confirmed", "arrived"].includes(b.status)) ?? [];

  if (error) return <main className="mx-auto max-w-6xl px-4 py-10"><Notice tone="error">{error.message}</Notice></main>;
  if (!mall || !data) return <main className="mx-auto max-w-6xl px-4"><Spinner label="Loading the car park" /></main>;

  const total = h * mall.ratePaisePerHour;
  // Mirrors the server: a "Now" booking ends on the nearest half-hour mark.
  const endIso = startIso
    ? (() => {
        const e = new Date(new Date(startIso).getTime() + h * 3600000);
        if (start?.key !== "now") return e.toISOString();
        const m = localMinute(e, mall.timezone);
        const r = Math.round(m / data.rules.slotStepMin) * data.rules.slotStepMin;
        return new Date(e.getTime() - (m - r) * 60000).toISOString();
      })()
    : null;

  function reserve() {
    if (!sel || !startIso) return;
    if (!me?.user) {
      const q = new URLSearchParams({ spot: sel.id, date: day!, start: start!.key, hours: String(h), type: vehicle });
      router.push(`/signin?next=${encodeURIComponent(`/m/${slug}?${q}`)}`);
      return;
    }
    setCheckout(true);
  }

  return (
    <main className="mx-auto max-w-6xl px-4 pb-32 sm:px-6 lg:pb-16">
      <a href="/places" className="mt-6 inline-flex items-center gap-1 text-sm text-ink-soft transition-colors hover:text-ink">
        <ChevronLeft className="size-4" aria-hidden /> All places
      </a>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[32px] font-medium leading-[1.15] sm:text-[36px]">{mall.name}</h1>
          <p className="mt-1 text-ink-soft">
            {mall.area}, {mall.city}. {rupees(mall.ratePaisePerHour)} per hour, on top of the mall&apos;s parking ticket.
          </p>
        </div>
      </div>

      {liveHere.map((b) => (
        <Link key={b.id} href={`/b/${b.id}`} className="mt-6 flex items-center gap-4 rounded-[var(--radius-card)] border border-kerb bg-slab p-3 pr-4 transition-colors hover:border-kerb-strong">
          <span className="asphalt grid h-12 min-w-14 place-items-center rounded-[var(--radius-control)] px-2 font-mono text-lg font-medium text-marking">{b.spot.code}</span>
          <span className="flex-1">
            <span className="block font-medium">{b.status === "pending_payment" ? "Finish paying to keep this bay" : b.status === "arrived" ? "You're parked here" : "Your pass is ready"}</span>
            <span className="text-sm text-ink-soft">
              {fmtDay(b.startAt, mall.timezone)}, {fmtTime(b.startAt, mall.timezone)} to {fmtTime(b.endAt, mall.timezone)}
            </span>
          </span>
          <span className="inline-flex h-8 items-center rounded-[var(--radius-control)] border border-kerb-strong px-3 text-sm font-medium">View pass</span>
        </Link>
      ))}

      <div className="mt-6">
        <Directions mall={mall} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section aria-labelledby="pick" className="min-w-0 space-y-4">
          <h2 id="pick" className="sr-only">
            Choose time and bay
          </h2>

          <div className="space-y-5 rounded-[var(--radius-card)] border border-kerb bg-slab p-5">
            {hasBikes && (
              <div className="inline-flex rounded-[var(--radius-control)] bg-raised p-1" role="radiogroup" aria-label="Vehicle">
                {(["car", "bike"] as const).map((v) => (
                  <button
                    key={v}
                    role="radio"
                    aria-checked={vehicle === v}
                    onClick={() => {
                      setVehicle(v);
                      setSelected(null);
                    }}
                    className={clsx(
                      "inline-flex h-8 items-center gap-2 rounded-[4px] px-3 text-sm transition-colors",
                      vehicle === v ? "bg-slab font-medium text-ink shadow-none" : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {v === "car" ? <Car className="size-4" /> : <Bike className="size-4" />}
                    {v === "car" ? "Car" : "Two-wheeler"}
                  </button>
                ))}
              </div>
            )}

            <div>
              <div className="mb-2 text-sm font-medium">Day</div>
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1">
                {days.map((d) => (
                  <button
                    key={d.date}
                    onClick={() => {
                      setDate(d.date);
                      setStartKey(null);
                    }}
                    className={clsx(
                      "h-9 shrink-0 rounded-[var(--radius-control)] border px-3 text-sm transition-colors",
                      d.date === day ? "border-sign bg-sign-wash font-medium text-sign-deep" : "border-kerb-strong bg-slab text-ink-soft hover:text-ink",
                    )}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-4">
              <label className="block">
                <span className="mb-2 block text-sm font-medium">Arriving at</span>
                <select
                  className="h-10 min-w-36 rounded-[var(--radius-control)] border border-kerb-strong bg-slab px-3 font-mono text-sm"
                  value={start?.key ?? ""}
                  onChange={(e) => setStartKey(e.target.value)}
                >
                  {starts.length === 0 && <option value="">No times left</option>}
                  {starts.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <span className="mb-2 block text-sm font-medium">Staying for</span>
                <div className="flex h-10 items-center rounded-[var(--radius-control)] border border-kerb-strong bg-slab">
                  <button className="grid h-full w-10 place-items-center text-ink-soft transition-colors hover:text-ink disabled:opacity-30" onClick={() => setHours(Math.max(1, h - 1))} disabled={h <= 1} aria-label="One hour less">
                    <Minus className="size-4" />
                  </button>
                  <span className="min-w-20 text-center font-mono text-sm" aria-live="polite">
                    {h} {h === 1 ? "hour" : "hours"}
                  </span>
                  <button className="grid h-full w-10 place-items-center text-ink-soft transition-colors hover:text-ink disabled:opacity-30" onClick={() => setHours(Math.min(maxHours, h + 1))} disabled={h >= maxHours} aria-label="One hour more">
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>
              {startIso && endIso && (
                <p className="pb-2 text-sm text-ink-muted">
                  {start?.key === "now" ? "From now" : fmtTime(startIso, mall.timezone)} until {fmtTime(endIso, mall.timezone)}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <p className="text-[15px]">
              {freeCount} of {typeCount} {vehicle === "car" ? "car" : "two-wheeler"} bays free for this time
            </p>
            <span className="inline-flex items-center gap-2 font-mono text-xs text-ink-muted" title="Availability refreshes every 10 seconds">
              <RefreshCw className={clsx("size-3", avail.loading && "animate-spin")} aria-hidden /> live
            </span>
          </div>

          <ParkingMap
            bays={bays}
            onSelect={(b) => setSelected(b.id)}
            entryLabel={mall.sectionLabel}
            footer="Booked bays show the hours they are taken. Change your time and they may be free."
          />
          {avail.error && <Notice tone="error">{avail.error.message}</Notice>}
          <MapLegend
            items={[
              { tone: "free", label: "Free" },
              { tone: "selected", label: "Your pick" },
              { tone: "taken", label: "Booked" },
              { tone: "mine", label: "Your booking" },
              { tone: "blocked", label: "Closed" },
            ]}
          />
        </section>

        {/* Summary: sticky card on desktop, bottom bar on mobile */}
        <aside className="lg:sticky lg:top-6 lg:self-start">
          <div className="hidden rounded-[var(--radius-card)] border border-kerb bg-slab p-5 lg:block">
            <Summary mall={mall} sel={sel} selUnavailable={Boolean(selUnavailable)} startIso={startIso} endIso={endIso} hours={h} total={total} isNow={start?.key === "now"} onReserve={reserve} rules={data.rules} />
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-kerb bg-slab px-4 py-3 lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="font-medium">{sel && !selUnavailable ? `Bay ${sel.code}` : "Tap a free bay"}</div>
            <div className="truncate font-mono text-sm text-ink-soft">
              {h}h, {rupees(total)}
            </div>
          </div>
          <Button size="lg" disabled={!sel || Boolean(selUnavailable) || !startIso} onClick={reserve}>
            {sel && !selUnavailable ? `Reserve ${sel.code}` : "Reserve"}
          </Button>
        </div>
      </div>

      {checkout && sel && startIso && me?.user && (
        <CheckoutSheet
          mall={mall}
          spot={sel}
          startIso={start?.key === "now" ? null : startIso}
          hours={h}
          total={total}
          defaults={{ name: me.profile?.name ?? me.user.name ?? "", phone: me.profile?.phone ?? me.user.phone ?? "", vehicle: me.profile?.vehicleNumber ?? "" }}
          onClose={() => setCheckout(false)}
          onBooked={(b) => router.push(`/b/${b.id}?pay=1`)}
          onTaken={() => {
            setCheckout(false);
            setSelected(null);
            avail.refresh();
          }}
        />
      )}
    </main>
  );
}

function Summary(props: {
  mall: Mall;
  sel: SpotAvailability | null;
  selUnavailable: boolean;
  startIso: string | null;
  endIso: string | null;
  hours: number;
  total: number;
  isNow: boolean;
  onReserve: () => void;
  rules: MallData["rules"];
}) {
  const { mall, sel, selUnavailable, startIso, endIso, hours, total } = props;
  return (
    <div>
      <div className="flex items-center gap-4">
        <span
          className={clsx(
            "grid h-16 min-w-16 place-items-center rounded-[var(--radius-control)] px-3 font-mono text-2xl font-medium",
            sel && !selUnavailable ? "asphalt text-marking" : "border border-dashed border-kerb-strong text-ink-muted",
          )}
        >
          {sel && !selUnavailable ? sel.code : "?"}
        </span>
        <div>
          <div className="font-medium">{sel && !selUnavailable ? `Row ${sel.rowLabel}, ${sel.rowName}` : "Pick a free bay on the map"}</div>
          <div className="text-sm text-ink-soft">{mall.sectionLabel}</div>
        </div>
      </div>
      {selUnavailable && <Notice tone="warn" className="mt-3">That bay was just booked. Pick another.</Notice>}
      <dl className="mt-5 space-y-2 border-t border-kerb pt-4 text-[15px]">
        <div className="flex justify-between">
          <dt className="text-ink-soft">When</dt>
          <dd className="text-right">{startIso ? `${fmtDay(startIso, mall.timezone)}, ${props.isNow ? "now" : fmtTime(startIso, mall.timezone)}` : "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ink-soft">Until</dt>
          <dd>{endIso ? fmtTime(endIso, mall.timezone) : "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ink-soft">
            {hours} × {rupees(mall.ratePaisePerHour)}
          </dt>
          <dd className="font-mono text-2xl font-medium">{rupees(total)}</dd>
        </div>
      </dl>
      <Button size="lg" className="mt-4 w-full" disabled={!sel || selUnavailable || !startIso} onClick={props.onReserve}>
        {sel && !selUnavailable ? `Reserve ${sel.code}` : "Reserve"}
      </Button>
      <ul className="mt-4 space-y-2 text-sm leading-5 text-ink-muted">
        <li className="flex gap-2">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          The bay is coned off for you. Arrive within {props.rules.noShowGraceMin} minutes of your start time or it&apos;s released.
        </li>
        <li>
          Cancellation charge: {props.rules.earlyCancelFeePercent}%, or {props.rules.lateCancelFeePercent}% within {props.rules.lateCancelWindowMin / 60} hour of
          the start. No refund after the start time. Need longer? Add hours from your pass.
        </li>
      </ul>
    </div>
  );
}

/** Keeps only digits, drops a pasted +91 / 0 prefix, and caps at 10 digits. */
function tenDigits(v: string) {
  let d = v.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  else if (d.length > 10 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
}

function CheckoutSheet(props: {
  mall: Mall;
  spot: SpotAvailability;
  startIso: string | null; // null = now
  hours: number;
  total: number;
  defaults: { name: string; phone: string; vehicle: string };
  onClose: () => void;
  onBooked: (b: Booking) => void;
  onTaken: () => void;
}) {
  const [name, setName] = useState(props.defaults.name);
  const [phone, setPhone] = useState(tenDigits(props.defaults.phone));
  const [vehicle, setVehicle] = useState(props.defaults.vehicle ? formatVehicle(props.defaults.vehicle) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!normalizeName(name)) errs.name = "Enter your name.";
    if (phone.length !== 10) errs.phone = "Enter all 10 digits of your mobile number.";
    else if (!normalizePhone(phone)) errs.phone = "Indian mobile numbers start with 6, 7, 8 or 9.";
    if (!normalizeVehicle(vehicle)) errs.vehicle = "Enter a number plate like DL 3C AB 1234.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      const { booking } = await api<{ booking: Booking }>("/api/bookings", {
        body: {
          mallSlug: props.mall.slug,
          spotId: props.spot.id,
          start: props.startIso ?? new Date().toISOString(),
          hours: props.hours,
          name,
          phone,
          vehicleNumber: vehicle,
        },
      });
      props.onBooked(booking);
    } catch (err) {
      const ce = err as ClientError;
      setBusy(false);
      if (ce.code === "SPOT_TAKEN") {
        setError(ce.message);
        setTimeout(props.onTaken, 1800);
      } else if (ce.code === "PENDING_EXISTS") {
        setError(ce.message);
      } else setError(ce.message);
    }
  }

  return (
    <Sheet open title={`Reserve bay ${props.spot.code}`} onClose={props.onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-ink-soft">The attendant checks these details when you arrive.</p>
        <Field label="Your name" error={errors.name}>
          <Input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!name} />
        </Field>
        <Field label="Mobile number" error={errors.phone} hint="So the attendant can call you if needed">
          <div className="flex">
            <span className="grid h-10 place-items-center rounded-l-[var(--radius-control)] border border-r-0 border-kerb-strong bg-raised px-3 font-mono text-sm text-ink-soft">+91</span>
            <Input
              className="rounded-l-none font-mono"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="9876543210"
              value={phone}
              onChange={(e) => setPhone(tenDigits(e.target.value))}
            />
          </div>
        </Field>
        <Field label="Vehicle number" error={errors.vehicle}>
          <Input
            value={vehicle}
            onChange={(e) => setVehicle(e.target.value.toUpperCase())}
            onBlur={() => {
              const v = normalizeVehicle(vehicle);
              if (v) setVehicle(formatVehicle(v));
            }}
            placeholder="DL 3C AB 1234"
            className="font-mono uppercase"
            autoFocus={Boolean(name) && !vehicle}
          />
        </Field>
        <div className="flex items-baseline justify-between border-t border-kerb pt-4">
          <span className="text-ink-soft">
            {props.hours} {props.hours === 1 ? "hour" : "hours"} × {rupees(props.mall.ratePaisePerHour)}
          </span>
          <span className="font-mono text-2xl font-medium">{rupees(props.total)}</span>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" size="lg" className="w-full" busy={busy}>
          Continue to pay {rupees(props.total)}
        </Button>
        <p className="text-center text-sm text-ink-muted">We hold the bay for 10 minutes while you pay</p>
      </form>
    </Sheet>
  );
}

export default function Page() {
  const { data: me } = useMe();
  return (
    <>
      <SiteHeader me={me} />
      <Suspense fallback={<Spinner />}>
        <MallBooking />
      </Suspense>
    </>
  );
}
