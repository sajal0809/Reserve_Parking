"use client";
import { useCallback, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import clsx from "clsx";
import { ChevronLeft, QrCode, RefreshCw, Search, Settings, SquarePlus } from "lucide-react";
import { OperatorGate } from "@/components/OperatorGate";
import { ParkingMap, MapLegend, type MapBay } from "@/components/ParkingMap";
import { QrScanner } from "@/components/QrScanner";
import { AddRowForm, MallForm } from "@/components/MallForm";
import { Button, Field, Input, Notice, Sheet, Spinner, StatusPill } from "@/components/ui";
import { api, ClientError, useNow, usePolling } from "@/lib/client";
import type { BoardSpot, Booking, OperatorBoard } from "@/lib/types";
import { fmtTime, rupees } from "@/lib/time";
import { formatPhone, formatVehicle } from "@/lib/validate";

const STATE_TEXT: Record<BoardSpot["state"], string> = {
  free: "Free",
  blocked: "Closed",
  held: "Held, awaiting payment",
  upcoming: "Reserved soon: keep cone",
  arriving: "Arriving now",
  occupied: "Parked",
  overstay: "Over time",
};

function Plate({ v, big }: { v: string; big?: boolean }) {
  return (
    <span className={clsx("inline-block whitespace-nowrap rounded-[4px] border border-ink bg-slab font-mono font-medium", big ? "border-2 px-3 py-1 text-2xl" : "px-1 text-xs")}>
      {formatVehicle(v)}
    </span>
  );
}

function useAction(after: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async (key: string, fn: () => Promise<unknown>) => {
      setBusy(key);
      setError(null);
      try {
        await fn();
        after();
        return true;
      } catch (e) {
        setError((e as ClientError).message);
        return false;
      } finally {
        setBusy(null);
      }
    },
    [after],
  );
  return { busy, error, run, setError };
}

/** Booking card shown after a scan / code lookup, with the one action the attendant needs. */
function PassResult({ b, wrongMall, onDone, tz }: { b: Booking; wrongMall: boolean; onDone: () => void; tz: string }) {
  const now = useNow(5000);
  const act = useAction(onDone);
  const start = new Date(b.startAt).getTime();
  const early = now < start - 15 * 60000;
  return (
    <div className="settle space-y-4 rounded-[var(--radius-card)] border border-kerb-strong bg-slab p-4">
      <div className="flex items-start gap-4">
        <span className="asphalt grid h-14 min-w-14 place-items-center rounded-[var(--radius-control)] px-2 font-mono text-2xl font-medium text-marking">{b.spot.code}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={b.status} />
            <span className="font-mono text-xs text-ink-muted">{b.code}</span>
          </div>
          <div className="mt-1 font-medium">
            {b.name}, {formatPhone(b.phone)}
          </div>
          <div className="text-sm text-ink-soft">
            {fmtTime(b.startAt, tz)} to {fmtTime(b.endAt, tz)} ({b.hours}h, {rupees(b.amountPaidPaise)} paid)
          </div>
        </div>
      </div>
      <div>
        <div className="mb-2 text-sm text-ink-soft">Check the number plate on the car</div>
        <Plate v={b.vehicleNumber} big />
      </div>
      {wrongMall && <Notice tone="error">This pass is for {b.mall.name}, not this place.</Notice>}
      {act.error && <Notice tone="error">{act.error}</Notice>}
      {b.status === "confirmed" && !wrongMall && (
        <>
          {early && <Notice tone="warn">Early: check-in opens 15 minutes before {fmtTime(b.startAt, tz)}.</Notice>}
          <Button variant="go" size="lg" className="w-full" disabled={early} busy={act.busy === "in"} onClick={() => act.run("in", () => api(`/api/operator/bookings/${b.id}/checkin`, { body: {} }))}>
            Plate matches, check in
          </Button>
          <p className="text-sm text-ink-muted">Then move the cone from bay {b.spot.code}</p>
        </>
      )}
      {b.status === "arrived" && <Notice tone="info">Already parked in {b.spot.code}</Notice>}
      {b.status === "pending_payment" && <Notice tone="warn">Not paid yet. Ask the customer to finish paying on their phone.</Notice>}
      {["completed", "cancelled", "no_show", "expired"].includes(b.status) && <Notice tone="error">This pass isn&apos;t valid any more. Don&apos;t let them into a reserved bay.</Notice>}
    </div>
  );
}

function CheckInPanel({ slug, tz, refresh }: { slug: string; tz: string; refresh: () => void }) {
  const [code, setCode] = useState("");
  const [scan, setScan] = useState(false);
  const [result, setResult] = useState<{ booking: Booking; wrongMall: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const lookup = useCallback(
    async (q: string) => {
      if (!q.trim()) return;
      setBusy(true);
      setError(null);
      try {
        const r = await api<{ booking: Booking; wrongMall: boolean }>(`/api/operator/lookup?q=${encodeURIComponent(q)}&mall=${slug}`);
        setResult(r);
        setScan(false);
      } catch (e) {
        setError((e as ClientError).message);
        setResult(null);
      } finally {
        setBusy(false);
      }
    },
    [slug],
  );

  return (
    <section className="space-y-3 rounded-[var(--radius-card)] border border-kerb bg-slab p-4" aria-labelledby="checkin">
      <h2 id="checkin" className="font-medium">
        Check a car in
      </h2>
      <Button size="lg" className="w-full" onClick={() => setScan(true)}>
        <QrCode className="size-4" aria-hidden /> Scan pass QR
      </Button>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          lookup(code);
        }}
      >
        <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Or type the code, like RP-7K3Q9" aria-label="Booking code" className="font-mono text-sm" />
        <Button type="submit" variant="secondary" busy={busy} aria-label="Find booking">
          <Search className="size-4" aria-hidden />
        </Button>
      </form>
      {error && <Notice tone="error">{error}</Notice>}
      {result && (
        <PassResult
          b={result.booking}
          wrongMall={result.wrongMall}
          tz={tz}
          onDone={() => {
            refresh();
            lookup(result.booking.code);
          }}
        />
      )}
      {scan && (
        <Sheet open title="Scan pass" onClose={() => setScan(false)}>
          <QrScanner onResult={lookup} />
          <p className="mt-3 text-sm text-ink-muted">Point the camera at the QR on the customer&apos;s phone</p>
        </Sheet>
      )}
    </section>
  );
}

function BaySheet({ spot, board, onClose, refresh }: { spot: BoardSpot; board: OperatorBoard; onClose: () => void; refresh: () => void }) {
  const tz = board.mall.timezone;
  const now = useNow(5000);
  const act = useAction(refresh);
  const [empty, setEmpty] = useState(false);
  const [reason, setReason] = useState("");
  const [target, setTarget] = useState("");
  const b = spot.current;
  const free = board.spots.filter((s) => s.state === "free" && s.vehicleType === spot.vehicleType && s.id !== spot.id);
  const graceOver = b && now > new Date(b.arriveBy).getTime();

  const close = async (key: string, fn: () => Promise<unknown>) => {
    if (await act.run(key, fn)) onClose();
  };

  return (
    <Sheet open title={`Bay ${spot.code}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="asphalt grid h-14 min-w-14 place-items-center rounded-[var(--radius-control)] px-2 font-mono text-2xl font-medium text-marking">{spot.code}</span>
          <div>
            <div className={clsx("font-medium", spot.state === "overstay" && "text-stop")}>{STATE_TEXT[spot.state]}</div>
            <div className="text-sm text-ink-soft">
              Row {spot.rowLabel}
              {spot.rowName ? `, ${spot.rowName}` : ""}. {spot.vehicleType === "bike" ? "Two-wheeler" : "Car"} bay
            </div>
          </div>
        </div>

        {spot.blocked && spot.blockedReason && <Notice tone="warn">Closed: {spot.blockedReason}</Notice>}

        {b && (
          <div className="rounded-[var(--radius-control)] bg-raised p-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={b.status} />
              <span className="font-mono text-xs text-ink-muted">{b.code}</span>
            </div>
            <div className="mt-2">
              <Plate v={b.vehicleNumber} />
            </div>
            <div className="mt-2 text-sm">
              {b.name}, {formatPhone(b.phone)}
            </div>
            <div className="text-sm text-ink-soft">
              {fmtTime(b.startAt, tz)} to {fmtTime(b.endAt, tz)}
              {b.arrivedAt ? `. Arrived ${fmtTime(b.arrivedAt, tz)}` : ""}
            </div>
          </div>
        )}
        {spot.next && spot.next.code !== b?.code && (
          <p className="text-sm text-ink-soft">
            Next booking: {spot.next.code} at {fmtTime(spot.next.startAt, tz)}
          </p>
        )}

        {act.error && <Notice tone="error">{act.error}</Notice>}

        {(spot.state === "occupied" || spot.state === "overstay") && b && (
          <div className="space-y-3 border-t border-kerb pt-4">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1 size-4 accent-[#5ab9fc]" checked={empty} onChange={(e) => setEmpty(e.target.checked)} />
              <span>I&apos;ve checked: the car has left and bay {spot.code} is empty.</span>
            </label>
            <Button variant="go" className="w-full" disabled={!empty} busy={act.busy === "vacate"} onClick={() => close("vacate", () => api(`/api/operator/bookings/${b.id}/vacate`, { body: { confirmedEmpty: true } }))}>
              Mark bay {spot.code} empty
            </Button>
          </div>
        )}

        {(spot.state === "arriving" || spot.state === "upcoming") && b && (
          <div className="flex flex-wrap gap-2 border-t border-kerb pt-4">
            {spot.state === "arriving" && (
              <Button variant="go" busy={act.busy === "in"} onClick={() => close("in", () => api(`/api/operator/bookings/${b.id}/checkin`, { body: {} }))}>
                Check in {formatVehicle(b.vehicleNumber)}
              </Button>
            )}
            {graceOver && (
              <Button variant="danger" busy={act.busy === "ns"} onClick={() => close("ns", () => api(`/api/operator/bookings/${b.id}/no-show`, { body: {} }))}>
                Release as no-show
              </Button>
            )}
          </div>
        )}

        {b && ["confirmed", "arrived", "pending_payment"].includes(b.status) && free.length > 0 && (
          <div className="space-y-2 border-t border-kerb pt-4">
            <div className="text-sm font-medium">Move this booking to another bay</div>
            <div className="flex gap-2">
              <select className="h-10 flex-1 rounded-[var(--radius-control)] border border-kerb-strong bg-slab px-3 font-mono text-sm" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Target bay">
                <option value="">Choose a free bay</option>
                {free.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code}
                  </option>
                ))}
              </select>
              <Button variant="secondary" disabled={!target} busy={act.busy === "mv"} onClick={() => close("mv", () => api(`/api/operator/bookings/${b.id}/reassign`, { body: { spotId: target } }))}>
                Move
              </Button>
            </div>
          </div>
        )}

        {!b && (
          <div className="space-y-2 border-t border-kerb pt-4">
            {spot.blocked ? (
              <Button variant="secondary" busy={act.busy === "open"} onClick={() => close("open", () => api(`/api/operator/spots/${encodeURIComponent(spot.id)}/block`, { body: { blocked: false } }))}>
                Reopen bay
              </Button>
            ) : (
              <>
                <Field label="Close this bay" hint="Closed bays can't be booked. Existing bookings stay; move them if needed.">
                  <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason, e.g. water leak" />
                </Field>
                <Button variant="danger" busy={act.busy === "close"} onClick={() => close("close", () => api(`/api/operator/spots/${encodeURIComponent(spot.id)}/block`, { body: { blocked: true, reason } }))}>
                  Close bay
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function IssueCard({ b, board, refresh }: { b: Booking; board: OperatorBoard; refresh: () => void }) {
  const act = useAction(refresh);
  const [note, setNote] = useState("");
  const [target, setTarget] = useState("");
  const free = board.spots.filter((s) => s.state === "free" && s.vehicleType === b.vehicleType);
  return (
    <div className="space-y-3 rounded-[var(--radius-card)] border border-kerb bg-slab p-4">
      <div className="flex items-center gap-2">
        <span className="size-2 rounded-full bg-cone" aria-hidden />
        <span className="asphalt rounded-[4px] px-2 py-0.5 font-mono text-sm font-medium text-marking">{b.spot.code}</span>
        <Plate v={b.vehicleNumber} />
        <span className="ml-auto font-mono text-xs text-ink-muted">{b.code}</span>
      </div>
      <p className="text-[15px]">&ldquo;{b.issueNote}&rdquo;</p>
      <p className="text-sm text-ink-soft">
        {b.name}, {formatPhone(b.phone)}
      </p>
      {act.error && <Notice tone="error">{act.error}</Notice>}
      <div className="flex gap-2">
        <select className="h-8 flex-1 rounded-[var(--radius-control)] border border-kerb-strong bg-slab px-2 font-mono text-sm" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Move to bay">
          <option value="">Move to free bay…</option>
          {free.map((s) => (
            <option key={s.id} value={s.id}>
              {s.code}
            </option>
          ))}
        </select>
        <Button size="sm" variant="secondary" disabled={!target} busy={act.busy === "mv"} onClick={() => act.run("mv", () => api(`/api/operator/bookings/${b.id}/reassign`, { body: { spotId: target } }))}>
          Move
        </Button>
      </div>
      <div className="flex gap-2">
        <Input className="h-8 text-sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you do?" aria-label="Resolution" />
        <Button size="sm" busy={act.busy === "res"} onClick={() => act.run("res", () => api(`/api/operator/bookings/${b.id}/resolve`, { body: { resolution: note || "Sorted by attendant" } }))}>
          Resolved
        </Button>
      </div>
    </div>
  );
}

function bayTone(s: BoardSpot): MapBay["tone"] {
  switch (s.state) {
    case "free":
      return "free";
    case "blocked":
      return "blocked";
    case "held":
    case "upcoming":
      return "cone";
    case "arriving":
      return "cone-alert";
    case "occupied":
      return "car";
    case "overstay":
      return "car-alert";
  }
}

function Board() {
  const { slug } = useParams<{ slug: string }>();
  const { data, error, refresh, loading } = usePolling<{ board: OperatorBoard }>(`/api/operator/malls/${slug}/board`, 5000);
  const [bay, setBay] = useState<string | null>(null);
  const [editing, setEditing] = useState<"mall" | "row" | null>(null);
  const board = data?.board;

  if (error && !board) return <main className="mx-auto max-w-6xl px-4 py-8"><Notice tone="error">{error.message}</Notice></main>;
  if (!board) return <main className="mx-auto max-w-6xl px-4"><Spinner label="Loading the board" /></main>;

  const tz = board.mall.timezone;
  const bays: MapBay[] = board.spots.map((s) => ({
    ...s,
    tone: bayTone(s),
    caption:
      s.state === "upcoming" || s.state === "held"
        ? fmtTime(s.current!.startAt, tz).replace(" ", "").toLowerCase()
        : s.state === "arriving"
          ? "arriving"
          : s.state === "overstay"
            ? "over time"
            : s.state === "occupied"
              ? `till ${fmtTime(s.current!.endAt, tz).replace(" ", "").toLowerCase()}`
              : s.state === "blocked"
                ? "closed"
                : undefined,
    label: `Bay ${s.code}: ${STATE_TEXT[s.state]}`,
  }));
  const selected = board.spots.find((s) => s.id === bay) ?? null;
  const st = board.stats;
  const refundDue = board.today.filter((b) => b.refunds.some((r) => r.status === "refund_due"));

  return (
    <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 sm:px-6">
      <Link href="/operator" className="inline-flex items-center gap-1 text-sm text-ink-soft transition-colors hover:text-ink">
        <ChevronLeft className="size-4" aria-hidden /> All places
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <h1 className="text-[28px] font-medium leading-[1.15]">{board.mall.name}</h1>
        <span className="inline-flex items-center gap-2 font-mono text-xs text-ink-muted">
          <RefreshCw className={clsx("size-3", loading && "animate-spin")} aria-hidden /> updated {fmtTime(board.now, tz)}
        </span>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setEditing("row")}>
            <SquarePlus className="size-4" aria-hidden /> Add bays
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setEditing("mall")}>
            <Settings className="size-4" aria-hidden /> Settings
          </Button>
        </div>
      </div>
      {error && <Notice tone="error" className="mt-3">Connection problem: showing the last update. {error.message}</Notice>}

      <dl className="mt-6 grid grid-cols-3 gap-3 sm:grid-cols-6">
        {[
          ["Free", st.free, ""],
          ["Parked", st.occupied, ""],
          ["Reserved", st.reserved, ""],
          ["Closed", st.blocked, ""],
          ["No-shows today", st.noShowsToday, st.noShowsToday ? "text-stop" : ""],
          ["Taken today", rupees(st.revenueTodayPaise), ""],
        ].map(([k, v, c]) => (
          <div key={k as string} className="rounded-[var(--radius-card)] border border-kerb bg-slab px-4 py-3">
            <dt className="text-sm text-ink-muted">{k}</dt>
            <dd className={clsx("mt-1 font-mono text-[28px] font-medium leading-none", c as string)}>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-[340px_1fr]">
        <div className="space-y-6">
          <CheckInPanel slug={slug} tz={tz} refresh={refresh} />
          {board.issues.length > 0 && (
            <section className="space-y-3" aria-labelledby="issues">
              <h2 id="issues" className="font-medium">
                Problems reported ({board.issues.length})
              </h2>
              {board.issues.map((b) => (
                <IssueCard key={b.id} b={b} board={board} refresh={refresh} />
              ))}
            </section>
          )}
          {refundDue.length > 0 && (
            <section className="space-y-2 rounded-[var(--radius-card)] border border-kerb bg-slab p-4">
              <h2 className="font-medium">Refunds to send</h2>
              {refundDue.map((b) => (
                <RefundRow key={b.id} b={b} refresh={refresh} />
              ))}
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <ParkingMap bays={bays} onSelect={(b) => setBay(b.id)} entryLabel={board.mall.sectionLabel} footer="Tap a bay to check in, free it, move a booking or close it." />
          <MapLegend
            items={[
              { tone: "free", label: "Free" },
              { tone: "cone", label: "Reserved: keep cone" },
              { tone: "cone-alert", label: "Arriving now" },
              { tone: "car", label: "Parked" },
              { tone: "car-alert", label: "Over time" },
              { tone: "blocked", label: "Closed" },
            ]}
          />

          <section className="rounded-[var(--radius-card)] border border-kerb bg-slab" aria-labelledby="today">
            <h2 id="today" className="border-b border-kerb px-4 py-3 font-medium">
              Today&apos;s bookings ({board.today.length})
            </h2>
            {board.today.length === 0 ? (
              <p className="px-4 py-6 text-ink-muted">No bookings today yet</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-ink-muted">
                    <tr>
                      <th className="px-4 py-2 font-normal">Time</th>
                      <th className="px-2 py-2 font-normal">Bay</th>
                      <th className="px-2 py-2 font-normal">Vehicle</th>
                      <th className="px-2 py-2 font-normal">Customer</th>
                      <th className="px-2 py-2 font-normal">Status</th>
                      <th className="px-4 py-2 text-right font-normal">Paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {board.today.map((b) => (
                      <tr key={b.id} className="border-t border-kerb">
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px]">
                          {fmtTime(b.startAt, tz)}–{fmtTime(b.endAt, tz)}
                        </td>
                        <td className="px-2 py-3 font-mono font-medium">{b.spot.code}</td>
                        <td className="px-2 py-3">
                          <Plate v={b.vehicleNumber} />
                        </td>
                        <td className="px-2 py-3">
                          <div>{b.name}</div>
                          <div className="text-ink-soft">{formatPhone(b.phone)}</div>
                        </td>
                        <td className="px-2 py-3">
                          <StatusPill status={b.status} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{rupees(b.amountPaidPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-[var(--radius-card)] border border-kerb bg-slab" aria-labelledby="log">
            <h2 id="log" className="border-b border-kerb px-4 py-3 font-medium">
              Activity
            </h2>
            <ol className="max-h-80 divide-y divide-kerb overflow-y-auto text-sm">
              {board.events.map((e) => (
                <li key={e.id} className="flex gap-4 px-4 py-2">
                  <span className="w-16 shrink-0 font-mono text-xs leading-5 text-ink-muted">{fmtTime(e.createdAt, tz)}</span>
                  <span>{e.detail ?? e.action}</span>
                </li>
              ))}
              {board.events.length === 0 && <li className="px-4 py-4 text-ink-muted">Nothing yet</li>}
            </ol>
          </section>
        </div>
      </div>

      {selected && <BaySheet spot={selected} board={board} onClose={() => setBay(null)} refresh={refresh} />}
      {editing === "mall" && (
        <MallForm
          mall={board.mall}
          onClose={() => setEditing(null)}
          onSaved={(m) => {
            setEditing(null);
            if (m.slug !== slug) window.location.href = `/operator/${m.slug}`;
            else refresh();
          }}
        />
      )}
      {editing === "row" && (
        <AddRowForm
          slug={slug}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
    </main>
  );
}

function RefundRow({ b, refresh }: { b: Booking; refresh: () => void }) {
  const act = useAction(refresh);
  const due = b.refunds.filter((r) => r.status === "refund_due").reduce((a, r) => a + r.amountPaise, 0);
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="flex-1">
        {b.code}, {b.name}: {rupees(due)}
      </span>
      <Button size="sm" variant="secondary" busy={Boolean(act.busy)} onClick={() => act.run("r", () => api(`/api/operator/bookings/${b.id}/refunded`, { body: {} }))}>
        Mark refunded
      </Button>
    </div>
  );
}

export default function OperatorMallPage() {
  return <OperatorGate>{() => <Board />}</OperatorGate>;
}
