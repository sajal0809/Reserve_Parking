import "server-only";
import crypto from "node:crypto";
import { getDb, isPgError, OVERLAP, type Queryable, type Row } from "./db";
import { RULES, cancelFeePercent, paymentsMode } from "./config";
import { ApiError } from "./http";
import type { AppUser } from "./auth";
import { actorLabel } from "./auth";
import type { Booking, BoardSpot, Mall, OperatorBoard, PendingPayment, Spot, SpotAvailability, VehicleType } from "./types";
import { localDate, localMinute, zonedToUtc, fmtTime } from "./time";
import { normalizeName, normalizePhone, normalizeVehicle, formatVehicle } from "./validate";
import * as razorpay from "./razorpay";

const MIN = 60_000;
const LIVE = `('pending_payment','confirmed','arrived')`;

// ───────────────────────────── mapping ─────────────────────────────

const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());

export function toMall(r: Row): Mall {
  return {
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    area: String(r.area ?? ""),
    city: String(r.city ?? ""),
    address: String(r.address ?? ""),
    mapsQuery: String(r.maps_query ?? ""),
    arrivalNote: String(r.arrival_note ?? ""),
    sectionLabel: String(r.section_label ?? ""),
    lat: r.lat == null ? null : Number(r.lat),
    lng: r.lng == null ? null : Number(r.lng),
    timezone: String(r.timezone),
    openMinute: Number(r.open_minute),
    closeMinute: Number(r.close_minute),
    ratePaisePerHour: Number(r.rate_paise_per_hour),
    maxHours: Number(r.max_hours),
    active: Boolean(r.active),
  };
}

function toSpot(r: Row): Spot {
  return {
    id: String(r.id),
    mallId: String(r.mall_id),
    code: String(r.code),
    rowLabel: String(r.row_label),
    rowName: String(r.row_name ?? ""),
    position: Number(r.position),
    vehicleType: r.vehicle_type as VehicleType,
    blocked: Boolean(r.blocked),
    blockedReason: (r.blocked_reason as string) ?? null,
  };
}

const BOOKING_SELECT = `
  select b.*, s.code as spot_code, s.row_name as spot_row_name, s.vehicle_type as spot_vehicle_type,
         m.slug as m_slug, m.name as m_name, m.area as m_area, m.city as m_city, m.address as m_address,
         m.maps_query as m_maps_query, m.arrival_note as m_arrival_note, m.section_label as m_section_label,
         m.timezone as m_timezone, m.rate_paise_per_hour as m_rate, m.close_minute as m_close
  from bookings b join spots s on s.id = b.spot_id join malls m on m.id = b.mall_id`;

async function toBookings(q: Queryable, rows: Row[], opts: { withToken?: boolean } = {}): Promise<Booking[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => String(r.id));
  const pays = await q.query(
    `select * from payments where booking_id = any($1::text[]) and status in ('created','refund_due','refunded') order by created_at desc`,
    [ids],
  );
  return rows.map((r) => {
    const mine = pays.filter((p) => p.booking_id === r.id);
    const open = mine.find((p) => p.status === "created" && new Date(p.expires_at as string).getTime() > Date.now());
    const pending: PendingPayment | null = open
      ? {
          id: String(open.id),
          kind: open.kind as "booking" | "extension",
          hours: Number(open.hours),
          amountPaise: Number(open.amount_paise),
          expiresAt: iso(open.expires_at)!,
          provider: open.provider as "razorpay" | "mock",
          orderId: (open.provider_order_id as string) ?? null,
        }
      : null;
    return {
      id: String(r.id),
      code: String(r.code),
      ...(opts.withToken ? { passToken: String(r.pass_token) } : {}),
      mall: {
        slug: String(r.m_slug),
        name: String(r.m_name),
        area: String(r.m_area),
        city: String(r.m_city),
        address: String(r.m_address),
        mapsQuery: String(r.m_maps_query),
        arrivalNote: String(r.m_arrival_note),
        sectionLabel: String(r.m_section_label),
        timezone: String(r.m_timezone),
        ratePaisePerHour: Number(r.m_rate),
        closeMinute: Number(r.m_close),
      },
      spot: { id: String(r.spot_id), code: String(r.spot_code), rowName: String(r.spot_row_name ?? ""), vehicleType: r.spot_vehicle_type as VehicleType },
      name: String(r.name),
      phone: String(r.phone),
      vehicleNumber: String(r.vehicle_number),
      vehicleType: r.vehicle_type as VehicleType,
      startAt: iso(r.start_at)!,
      endAt: iso(r.end_at)!,
      arriveBy: new Date(new Date(r.start_at as string).getTime() + RULES.noShowGraceMin * MIN).toISOString(),
      hours: Number(r.hours),
      amountPaidPaise: Number(r.amount_paid_paise),
      status: r.status as Booking["status"],
      holdExpiresAt: iso(r.hold_expires_at),
      arrivedAt: iso(r.arrived_at),
      vacatedAt: iso(r.vacated_at),
      issueStatus: (r.issue_status as Booking["issueStatus"]) ?? null,
      issueNote: (r.issue_note as string) ?? null,
      issueResolution: (r.issue_resolution as string) ?? null,
      pendingPayment: pending,
      refunds: mine
        .filter((p) => p.status === "refund_due" || p.status === "refunded")
        .map((p) => ({ amountPaise: Number(p.refund_amount_paise ?? p.amount_paise), status: p.status as "refund_due" | "refunded" })),
      createdAt: iso(r.created_at)!,
    };
  });
}

async function log(q: Queryable, e: { mallId?: string | null; bookingId?: string | null; spotId?: string | null; actor: string; action: string; detail?: string }) {
  await q.query(`insert into events (mall_id, booking_id, spot_id, actor, action, detail) values ($1,$2,$3,$4,$5,$6)`, [
    e.mallId ?? null,
    e.bookingId ?? null,
    e.spotId ?? null,
    e.actor,
    e.action,
    e.detail ?? null,
  ]);
}

function newCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(5);
  return "RP-" + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

// ───────────────────────────── housekeeping ─────────────────────────────

let lastSweep = 0;

/**
 * Releases what has run out: unpaid holds (10 min), no-shows (10 min after start), unpaid extensions.
 * Runs lazily before reads/writes (throttled) and from /api/cron/sweep.
 */
export async function sweep(force = false) {
  if (!force && Date.now() - lastSweep < 10_000) return;
  lastSweep = Date.now();
  const db = await getDb();
  await db.tx(async (q) => {
    const expired = await q.query(
      `update bookings set status='expired', updated_at=now()
       where status='pending_payment' and hold_expires_at < now() returning id, mall_id, spot_id, code`,
    );
    await q.query(`update payments set status='expired' where kind='booking' and status='created' and expires_at < now()`);
    for (const b of expired) await log(q, { mallId: b.mall_id as string, bookingId: b.id as string, spotId: b.spot_id as string, actor: "system", action: "hold_expired", detail: `${b.code}: not paid within ${RULES.paymentHoldMin} min, spot released` });

    const noShows = await q.query(
      `update bookings set status='no_show', updated_at=now()
       where status='confirmed' and start_at + make_interval(mins => $1::int) < now() returning id, mall_id, spot_id, code`,
      [RULES.noShowGraceMin],
    );
    for (const b of noShows) await log(q, { mallId: b.mall_id as string, bookingId: b.id as string, spotId: b.spot_id as string, actor: "system", action: "no_show", detail: `${b.code}: didn't arrive within ${RULES.noShowGraceMin} min of start, spot released` });

    const exts = await q.query(`select * from payments where kind='extension' and status='created' and expires_at < now()`);
    for (const p of exts) {
      await q.query(
        `update bookings set end_at=$2, block_end_at=$3, hours=hours-$4, updated_at=now()
         where id=$1 and end_at = $2::timestamptz + make_interval(hours => $4::int)`,
        [p.booking_id, p.prev_end_at, p.prev_block_end_at, Number(p.hours)],
      );
      await q.query(`update payments set status='expired' where id=$1`, [p.id]);
    }
  });
}

// ───────────────────────────── malls & availability ─────────────────────────────

export async function listMalls(includeInactive = false) {
  const db = await getDb();
  const rows = await db.query(
    `select m.*, (select count(*) from spots s where s.mall_id=m.id and not s.blocked) as spot_count
     from malls m ${includeInactive ? "" : "where m.active"} order by m.name`,
  );
  return rows.map((r) => ({ ...toMall(r), spotCount: Number(r.spot_count) }));
}

export async function getMall(slug: string) {
  const db = await getDb();
  const [r] = await db.query(`select * from malls where slug=$1`, [slug]);
  if (!r) throw new ApiError(404, "MALL_NOT_FOUND", "We couldn't find that place.");
  return toMall(r);
}

export async function getSpots(mallId: string) {
  const db = await getDb();
  const rows = await db.query(`select * from spots where mall_id=$1 order by row_label, position`, [mallId]);
  return rows.map(toSpot);
}

type Window = { start: Date; end: Date; blockEnd: Date; hours: number };

/** "Now" bookings end on the nearest half-hour mark (20:03 + 1h → 21:00), so the next slot stays bookable. */
export function roundToGrid(t: Date, timeZone: string) {
  const step = RULES.slotStepMin;
  const m = localMinute(t, timeZone);
  const rounded = Math.round(m / step) * step;
  return new Date(t.getTime() - (m - rounded) * MIN - t.getUTCSeconds() * 1000 - t.getUTCMilliseconds());
}

/** Checks a requested time window against the mall's rules. `start` is an ISO instant. */
export function checkWindow(mall: Mall, startIso: string, hours: number, now = new Date()): Window {
  const start = new Date(startIso);
  if (isNaN(start.getTime())) throw new ApiError(422, "BAD_TIME", "Pick a start time.");
  if (!Number.isInteger(hours) || hours < 1 || hours > mall.maxHours)
    throw new ApiError(422, "BAD_HOURS", `You can book 1–${mall.maxHours} hours.`);
  const minute = localMinute(start, mall.timezone);
  const onGrid = minute % RULES.slotStepMin === 0 && start.getUTCSeconds() === 0;
  const isNow = Math.abs(start.getTime() - now.getTime()) <= 3 * MIN;
  if (!onGrid && !isNow) throw new ApiError(422, "BAD_TIME", "Pick one of the listed start times.");
  if (start.getTime() < now.getTime() - 3 * MIN) throw new ApiError(422, "PAST_TIME", "That time has already passed.");
  if (start.getTime() > now.getTime() + RULES.bookAheadDays * 24 * 60 * MIN)
    throw new ApiError(422, "TOO_FAR", `You can book up to ${RULES.bookAheadDays} days ahead.`);
  const day = localDate(start, mall.timezone);
  const open = zonedToUtc(day, mall.openMinute, mall.timezone);
  const close = zonedToUtc(day, mall.closeMinute, mall.timezone);
  let end = new Date(start.getTime() + hours * 60 * MIN);
  if (isNow && !onGrid) end = roundToGrid(end, mall.timezone);
  if (start < open || end > close)
    throw new ApiError(422, "OUTSIDE_HOURS", `Parking bookings run ${fmtTime(open, mall.timezone)}–${fmtTime(close, mall.timezone)}. Try fewer hours or an earlier start.`);
  return { start, end, blockEnd: new Date(end.getTime() + RULES.turnoverBufferMin * MIN), hours };
}

export async function availability(mall: Mall, startIso: string, hours: number, user: AppUser | null): Promise<SpotAvailability[]> {
  await sweep();
  const w = checkWindow(mall, startIso, hours);
  const db = await getDb();
  const spots = await getSpots(mall.id);
  const clashes = await db.query(
    `select spot_id, user_id, start_at, end_at from bookings
     where mall_id=$1 and status in ${LIVE} and tstzrange(start_at, block_end_at, '[)') && tstzrange($2::timestamptz, $3::timestamptz, '[)')`,
    [mall.id, w.start, w.blockEnd],
  );
  return spots.map((s) => {
    const c = clashes.filter((x) => x.spot_id === s.id);
    const state = s.blocked ? "blocked" : c.some((x) => user && x.user_id === user.id) ? "mine" : c.length ? "taken" : "free";
    const busy = c
      .map((x) => ({ startAt: iso(x.start_at)!, endAt: iso(x.end_at)! }))
      .sort((a, b) => a.startAt.localeCompare(b.startAt));
    return { ...s, state, busy };
  });
}

// ───────────────────────────── customer bookings ─────────────────────────────

export async function getProfile(userId: string) {
  const db = await getDb();
  const [p] = await db.query(`select * from profiles where user_id=$1`, [userId]);
  return p ? { name: (p.name as string) ?? null, phone: (p.phone as string) ?? null, vehicleNumber: (p.vehicle_number as string) ?? null } : null;
}

export type CreateBookingInput = { mallSlug: string; spotId: string; start: string; hours: number; name: string; phone: string; vehicleNumber: string };

export async function createBooking(user: AppUser, input: CreateBookingInput) {
  await sweep(true);
  const mall = await getMall(input.mallSlug);
  if (!mall.active) throw new ApiError(422, "MALL_CLOSED", "Bookings for this place are paused.");
  const w = checkWindow(mall, input.start, input.hours);
  const name = normalizeName(input.name);
  const phone = normalizePhone(input.phone);
  const vehicle = normalizeVehicle(input.vehicleNumber);
  if (!name) throw new ApiError(422, "BAD_NAME", "Enter your name.");
  if (!phone) throw new ApiError(422, "BAD_PHONE", "Enter a valid 10-digit Indian mobile number.");
  if (!vehicle) throw new ApiError(422, "BAD_VEHICLE", "Enter a valid vehicle number, e.g. DL 3C AB 1234.");

  const db = await getDb();
  const id = crypto.randomUUID();
  const paymentId = crypto.randomUUID();
  const amount = w.hours * mall.ratePaisePerHour;
  const holdUntil = new Date(Date.now() + RULES.paymentHoldMin * MIN);
  const provider = paymentsMode();

  const spot = await db.tx(async (q) => {
    const [s] = await q.query(`select * from spots where id=$1 and mall_id=$2`, [input.spotId, mall.id]);
    if (!s) throw new ApiError(404, "SPOT_NOT_FOUND", "That spot doesn't exist.");
    if (s.blocked) throw new ApiError(409, "SPOT_TAKEN", "That spot isn't available right now. Pick another.");

    const [{ pending, live }] = await q.query<{ pending: number; live: number }>(
      `select count(*) filter (where status='pending_payment')::int as pending,
              count(*) filter (where status in ('confirmed','arrived'))::int as live
       from bookings where user_id=$1`,
      [user.id],
    );
    if (pending >= RULES.maxPendingPerUser)
      throw new ApiError(409, "PENDING_EXISTS", "You already have a booking waiting for payment. Pay for it or cancel it first.");
    if (live >= RULES.maxLivePerUser) throw new ApiError(409, "TOO_MANY", `You can have up to ${RULES.maxLivePerUser} upcoming bookings at a time.`);

    try {
      await q.query(`savepoint ins`);
      await q.query(
        `insert into bookings (id, code, pass_token, mall_id, spot_id, user_id, name, phone, vehicle_number, vehicle_type,
                               start_at, end_at, block_end_at, hours, status, hold_expires_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'pending_payment',$15)`,
        [id, newCode(), crypto.randomBytes(18).toString("base64url"), mall.id, s.id, user.id, name, phone, vehicle, s.vehicle_type, w.start, w.end, w.blockEnd, w.hours, holdUntil],
      );
      await q.query(`release savepoint ins`);
    } catch (e) {
      if (isPgError(e, OVERLAP)) {
        await q.query(`rollback to savepoint ins`);
        throw new ApiError(409, "SPOT_TAKEN", `Someone just booked ${s.code} for that time. Please pick another spot.`);
      }
      throw e;
    }
    await q.query(
      `insert into payments (id, booking_id, user_id, kind, hours, amount_paise, provider, expires_at) values ($1,$2,$3,'booking',$4,$5,$6,$7)`,
      [paymentId, id, user.id, w.hours, amount, provider, holdUntil],
    );
    await q.query(
      `insert into profiles (user_id, name, phone, vehicle_number, updated_at) values ($1,$2,$3,$4,now())
       on conflict (user_id) do update set name=excluded.name, phone=excluded.phone, vehicle_number=excluded.vehicle_number, updated_at=now()`,
      [user.id, name, phone, vehicle],
    );
    await log(q, { mallId: mall.id, bookingId: id, spotId: String(s.id), actor: user.id, action: "booked", detail: `${s.code} booked for ${formatVehicle(vehicle)}, ${w.hours}h from ${fmtTime(w.start, mall.timezone)}, awaiting payment` });
    return s;
  });

  try {
    await ensureOrder(paymentId);
  } catch (e) {
    console.error("[payments] order failed", e);
    await db.tx(async (q) => {
      await q.query(`update bookings set status='expired', updated_at=now() where id=$1 and status='pending_payment'`, [id]);
      await q.query(`update payments set status='failed', note='order creation failed' where id=$1`, [paymentId]);
    });
    throw new ApiError(502, "PAYMENT_UNAVAILABLE", "Payments are unavailable right now, so we released the spot. Please try again.");
  }
  void spot;
  return getBooking(user, id);
}

/** Makes sure a payment has a Razorpay order (no-op for mock payments). */
async function ensureOrder(paymentId: string) {
  const db = await getDb();
  const [p] = await db.query(`select p.*, b.code, b.mall_id from payments p join bookings b on b.id=p.booking_id where p.id=$1`, [paymentId]);
  if (!p || p.provider !== "razorpay" || p.provider_order_id) return;
  const orderId = await razorpay.createOrder({
    amountPaise: Number(p.amount_paise),
    receipt: String(p.id),
    notes: { booking: String(p.code), payment: String(p.id), kind: String(p.kind) },
  });
  await db.query(`update payments set provider_order_id=$2 where id=$1 and provider_order_id is null`, [paymentId, orderId]);
}

export async function getBooking(user: AppUser, id: string) {
  await sweep();
  const db = await getDb();
  const rows = await db.query(`${BOOKING_SELECT} where b.id=$1`, [id]);
  if (!rows[0] || (rows[0].user_id !== user.id && !user.isOperator)) throw new ApiError(404, "BOOKING_NOT_FOUND", "We couldn't find that booking.");
  const [b] = await toBookings(db, rows, { withToken: rows[0].user_id === user.id });
  return b;
}

export async function myBookings(user: AppUser) {
  await sweep();
  const db = await getDb();
  const rows = await db.query(`${BOOKING_SELECT} where b.user_id=$1 order by b.start_at desc limit 50`, [user.id]);
  return toBookings(db, rows, { withToken: true });
}

async function loadOwned(q: Queryable, user: AppUser, id: string, lock = true) {
  const [b] = await q.query(`select * from bookings where id=$1 ${lock ? "for update" : ""}`, [id]);
  if (!b || b.user_id !== user.id) throw new ApiError(404, "BOOKING_NOT_FOUND", "We couldn't find that booking.");
  return b;
}

export async function extendBooking(user: AppUser, id: string, hours: number) {
  await sweep(true);
  if (!Number.isInteger(hours) || hours < 1 || hours > 12) throw new ApiError(422, "BAD_HOURS", "Choose how many hours to add.");
  const db = await getDb();
  const paymentId = crypto.randomUUID();
  await db.tx(async (q) => {
    const b = await loadOwned(q, user, id);
    if (b.status !== "confirmed" && b.status !== "arrived") throw new ApiError(409, "NOT_EXTENDABLE", "Only active bookings can be extended.");
    const [open] = await q.query(`select id from payments where booking_id=$1 and kind='extension' and status='created'`, [id]);
    if (open) throw new ApiError(409, "EXTENSION_PENDING", "You already have an extension waiting for payment.");
    const [m] = await q.query(`select * from malls where id=$1`, [b.mall_id]);
    const mall = toMall(m);
    const end = new Date(b.end_at as string);
    const newEnd = new Date(end.getTime() + hours * 60 * MIN);
    const close = zonedToUtc(localDate(new Date(b.start_at as string), mall.timezone), mall.closeMinute, mall.timezone);
    if (newEnd > close) throw new ApiError(422, "OUTSIDE_HOURS", `Bookings end at ${fmtTime(close, mall.timezone)}. You can add up to ${Math.max(0, Math.floor((close.getTime() - end.getTime()) / 3600000))} hour(s).`);
    const newBlockEnd = new Date(newEnd.getTime() + RULES.turnoverBufferMin * MIN);
    try {
      await q.query(`savepoint ext`);
      await q.query(`update bookings set end_at=$2, block_end_at=$3, hours=hours+$4, updated_at=now() where id=$1`, [id, newEnd, newBlockEnd, hours]);
      await q.query(`release savepoint ext`);
    } catch (e) {
      if (isPgError(e, OVERLAP)) {
        await q.query(`rollback to savepoint ext`);
        const [next] = await q.query(
          `select min(start_at) as s from bookings where spot_id=$1 and id<>$2 and status in ${LIVE} and start_at >= $3`,
          [b.spot_id, id, end],
        );
        const room = next?.s ? Math.floor((new Date(next.s as string).getTime() - RULES.turnoverBufferMin * MIN - end.getTime()) / 3600000) : 0;
        throw new ApiError(409, "SPOT_BOOKED_AFTER", room > 0 ? `Someone has booked this spot after you. You can add up to ${room} hour(s).` : "Someone has booked this spot right after you, so it can't be extended.", { maxHours: Math.max(0, room) });
      }
      throw e;
    }
    await q.query(
      `insert into payments (id, booking_id, user_id, kind, hours, amount_paise, provider, prev_end_at, prev_block_end_at, expires_at)
       values ($1,$2,$3,'extension',$4,$5,$6,$7,$8,$9)`,
      [paymentId, id, user.id, hours, hours * mall.ratePaisePerHour, paymentsMode(), end, b.block_end_at, new Date(Date.now() + RULES.paymentHoldMin * MIN)],
    );
    await log(q, { mallId: b.mall_id as string, bookingId: id, spotId: b.spot_id as string, actor: user.id, action: "extend_requested", detail: `${b.code}: +${hours}h until ${fmtTime(newEnd, mall.timezone)}, awaiting payment` });
  });
  try {
    await ensureOrder(paymentId);
  } catch (e) {
    console.error("[payments] order failed", e);
    await revertExtension(paymentId, "order creation failed");
    throw new ApiError(502, "PAYMENT_UNAVAILABLE", "Payments are unavailable right now. Please try again.");
  }
  return getBooking(user, id);
}

async function revertExtension(paymentId: string, note: string) {
  const db = await getDb();
  await db.tx(async (q) => {
    const [p] = await q.query(`select * from payments where id=$1 and status='created' for update`, [paymentId]);
    if (!p) return;
    await q.query(`update bookings set end_at=$2, block_end_at=$3, hours=hours-$4, updated_at=now() where id=$1`, [p.booking_id, p.prev_end_at, p.prev_block_end_at, Number(p.hours)]);
    await q.query(`update payments set status='failed', note=$2 where id=$1`, [paymentId, note]);
  });
}

/** Customer gives up on an unpaid extension. */
export async function cancelExtension(user: AppUser, bookingId: string) {
  const db = await getDb();
  const [p] = await db.query(`select id from payments where booking_id=$1 and user_id=$2 and kind='extension' and status='created'`, [bookingId, user.id]);
  if (p) await revertExtension(String(p.id), "cancelled by customer");
  return getBooking(user, bookingId);
}

export async function cancelBooking(user: AppUser, id: string) {
  await sweep(true);
  const db = await getDb();
  const refunds = await db.tx(async (q) => {
    const b = await loadOwned(q, user, id);
    const start = new Date(b.start_at as string);
    if (b.status === "pending_payment") {
      await q.query(`update bookings set status='cancelled', cancelled_at=now(), updated_at=now() where id=$1`, [id]);
      await q.query(`update payments set status='expired', note='booking cancelled before payment' where booking_id=$1 and status='created'`, [id]);
      await log(q, { mallId: b.mall_id as string, bookingId: id, spotId: b.spot_id as string, actor: user.id, action: "cancelled", detail: `${b.code}: cancelled before payment` });
      return [];
    }
    if (b.status !== "confirmed") throw new ApiError(409, "NOT_CANCELLABLE", b.status === "arrived" ? "You're already parked. Ask the attendant to check you out." : "This booking can't be cancelled.");
    const fee = cancelFeePercent(start.getTime(), Date.now());
    const pct = 100 - fee; // refunded share
    await q.query(`update bookings set status='cancelled', cancelled_at=now(), updated_at=now() where id=$1`, [id]);
    await q.query(`update payments set status='expired', note='booking cancelled' where booking_id=$1 and status='created'`, [id]);
    let toRefund: Row[] = [];
    if (pct > 0) {
      toRefund = await q.query(
        `update payments set status='refund_due', refund_amount_paise = (amount_paise * $2::int) / 100, note=$3
         where booking_id=$1 and status='paid' returning *`,
        [id, pct, `cancelled by customer: ${fee}% cancellation charge`],
      );
    }
    const back = toRefund.reduce((a, p) => a + Number(p.refund_amount_paise), 0);
    await log(q, {
      mallId: b.mall_id as string,
      bookingId: id,
      spotId: b.spot_id as string,
      actor: user.id,
      action: "cancelled",
      detail: fee >= 100 ? `${b.code}: cancelled after the start time, no refund, bay freed` : `${b.code}: cancelled, ${fee}% charge, ₹${back / 100} refunded`,
    });
    return toRefund;
  });
  for (const p of refunds) await tryRefund(p);
  return getBooking(user, id);
}

/** Refunds via Razorpay when possible; otherwise the payment stays 'refund_due' for the operator to handle. */
async function tryRefund(p: Row) {
  const db = await getDb();
  try {
    if (p.provider === "razorpay") {
      if (!p.provider_payment_id) return;
      const amount = Number(p.refund_amount_paise ?? p.amount_paise);
      if (amount > 0) await razorpay.refundPayment(String(p.provider_payment_id), amount, "Booking cancelled");
    }
    await db.query(`update payments set status='refunded', refunded_at=now() where id=$1 and status='refund_due'`, [p.id]);
  } catch (e) {
    console.error("[payments] refund failed, left as refund_due", e);
  }
}

export async function reportIssue(user: AppUser, id: string, note: string) {
  const text = (note ?? "").trim().slice(0, 500);
  if (text.length < 3) throw new ApiError(422, "BAD_NOTE", "Tell us briefly what's wrong.");
  const db = await getDb();
  await db.tx(async (q) => {
    const b = await loadOwned(q, user, id);
    if (!["confirmed", "arrived"].includes(String(b.status))) throw new ApiError(409, "NOT_ACTIVE", "You can report a problem only for an active booking.");
    await q.query(`update bookings set issue_status='open', issue_note=$2, issue_resolution=null, updated_at=now() where id=$1`, [id, text]);
    await log(q, { mallId: b.mall_id as string, bookingId: id, spotId: b.spot_id as string, actor: user.id, action: "issue_reported", detail: `${b.code}: ${text}` });
  });
  return getBooking(user, id);
}

// ───────────────────────────── payments ─────────────────────────────

export async function paymentForCheckout(user: AppUser, paymentId: string) {
  const db = await getDb();
  const [p] = await db.query(`select * from payments where id=$1 and user_id=$2`, [paymentId, user.id]);
  if (!p) throw new ApiError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
  if (p.status !== "created" || new Date(p.expires_at as string).getTime() < Date.now()) throw new ApiError(409, "PAYMENT_CLOSED", "This payment window has closed. Please book again.");
  await ensureOrder(paymentId);
  const [fresh] = await db.query(`select * from payments where id=$1`, [paymentId]);
  return {
    id: String(fresh.id),
    provider: fresh.provider as "razorpay" | "mock",
    orderId: (fresh.provider_order_id as string) ?? null,
    amountPaise: Number(fresh.amount_paise),
    keyId: fresh.provider === "razorpay" ? process.env.RAZORPAY_KEY_ID! : null,
    prefill: { name: user.name ?? "", email: user.email ?? "", contact: user.phone ?? "" },
  };
}

/**
 * Marks a payment as paid (idempotent). Called from Checkout verification, the webhook, or mock payments.
 * If the hold had already lapsed, it re-claims the spot when still free; otherwise the money is flagged for refund.
 */
export async function markPaid(paymentId: string, providerPaymentId: string | null) {
  const db = await getDb();
  const outcome = await db.tx(async (q) => {
    const [p] = await q.query(`select * from payments where id=$1 for update`, [paymentId]);
    if (!p) throw new ApiError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
    if (p.status === "paid" || p.status === "refunded" || p.status === "refund_due") return { status: p.status as string, bookingId: String(p.booking_id) };
    const [b] = await q.query(`select * from bookings where id=$1 for update`, [p.booking_id]);
    const amount = Number(p.amount_paise);
    let ok = false;

    if (p.kind === "booking") {
      if (b.status === "pending_payment") ok = true;
      else if (b.status === "expired") {
        try {
          await q.query(`savepoint revive`);
          await q.query(`update bookings set status='pending_payment' where id=$1`, [b.id]);
          await q.query(`release savepoint revive`);
          ok = new Date(b.start_at as string).getTime() + RULES.noShowGraceMin * MIN > Date.now();
          if (!ok) await q.query(`update bookings set status='expired' where id=$1`, [b.id]);
        } catch (e) {
          if (!isPgError(e, OVERLAP)) throw e;
          await q.query(`rollback to savepoint revive`);
        }
      }
      if (ok) {
        await q.query(
          `update bookings set status='confirmed', hold_expires_at=null, amount_paid_paise=amount_paid_paise+$2, updated_at=now() where id=$1`,
          [b.id, amount],
        );
      }
    } else {
      const expectedEnd = new Date(new Date(p.prev_end_at as string).getTime() + Number(p.hours) * 60 * MIN).getTime();
      if (p.status === "created" && new Date(b.end_at as string).getTime() === expectedEnd) ok = true;
      else if (["confirmed", "arrived"].includes(String(b.status))) {
        // Extension lapsed and was rolled back: try to apply it again.
        const newEnd = new Date(new Date(b.end_at as string).getTime() + Number(p.hours) * 60 * MIN);
        try {
          await q.query(`savepoint reext`);
          await q.query(`update bookings set end_at=$2, block_end_at=$3, hours=hours+$4 where id=$1`, [b.id, newEnd, new Date(newEnd.getTime() + RULES.turnoverBufferMin * MIN), Number(p.hours)]);
          await q.query(`release savepoint reext`);
          ok = true;
        } catch (e) {
          if (!isPgError(e, OVERLAP)) throw e;
          await q.query(`rollback to savepoint reext`);
        }
      }
      if (ok) await q.query(`update bookings set amount_paid_paise=amount_paid_paise+$2, updated_at=now() where id=$1`, [b.id, amount]);
    }

    const status = ok ? "paid" : "refund_due";
    await q.query(`update payments set status=$2, provider_payment_id=coalesce($3, provider_payment_id), paid_at=now(), note=$4 where id=$1`, [
      p.id,
      status,
      providerPaymentId,
      ok ? null : "paid after the hold lapsed and the spot was taken",
    ]);
    await log(q, {
      mallId: b.mall_id as string,
      bookingId: b.id as string,
      spotId: b.spot_id as string,
      actor: "system",
      action: ok ? (p.kind === "booking" ? "paid" : "extended") : "refund_due",
      detail: ok
        ? `${b.code}: ₹${amount / 100} received${p.kind === "extension" ? ` for +${p.hours}h` : ""}`
        : `${b.code}: ₹${amount / 100} received after the hold lapsed, refund due`,
    });
    return { status, bookingId: String(b.id), refund: ok ? null : { ...p, provider_payment_id: providerPaymentId ?? p.provider_payment_id } };
  });
  if (outcome.refund) {
    await db.query(`update payments set status='refund_due' where id=$1`, [paymentId]);
    await tryRefund({ ...outcome.refund, status: "refund_due" });
  }
  return outcome;
}

export async function paymentByOrder(orderId: string) {
  const db = await getDb();
  const [p] = await db.query(`select * from payments where provider_order_id=$1`, [orderId]);
  return p ?? null;
}

// ───────────────────────────── operator ─────────────────────────────

export async function operatorBoard(slug: string): Promise<OperatorBoard> {
  await sweep();
  const mall = await getMall(slug);
  const db = await getDb();
  const now = new Date();
  const spots = await getSpots(mall.id);
  const today = localDate(now, mall.timezone);
  const dayStart = zonedToUtc(today, 0, mall.timezone);
  const dayEnd = zonedToUtc(today, 24 * 60, mall.timezone);

  const liveRows = await db.query(`${BOOKING_SELECT} where b.mall_id=$1 and b.status in ${LIVE} and b.block_end_at > now() - interval '12 hours' order by b.start_at`, [mall.id]);
  const live = await toBookings(db, liveRows);
  const todayRows = await db.query(`${BOOKING_SELECT} where b.mall_id=$1 and b.start_at >= $2 and b.start_at < $3 order by b.start_at`, [mall.id, dayStart, dayEnd]);
  const todays = await toBookings(db, todayRows);
  const issueRows = await db.query(`${BOOKING_SELECT} where b.mall_id=$1 and b.issue_status='open' order by b.updated_at desc`, [mall.id]);
  const issues = await toBookings(db, issueRows);
  const events = await db.query(
    `select e.*, s.code as spot_code from events e left join spots s on s.id=e.spot_id where e.mall_id=$1 order by e.id desc limit 40`,
    [mall.id],
  );
  const [rev] = await db.query(
    `select coalesce(sum(p.amount_paise) filter (where p.status='paid'),0)::int as paid
     from payments p join bookings b on b.id=p.booking_id where b.mall_id=$1 and p.paid_at >= $2 and p.paid_at < $3`,
    [mall.id, dayStart, dayEnd],
  );

  const t = now.getTime();
  const board: BoardSpot[] = spots.map((s) => {
    const mine = live.filter((b) => b.spot.id === s.id);
    const arrived = mine.find((b) => b.status === "arrived");
    const next = mine
      .filter((b) => b.status !== "arrived" && new Date(b.startAt).getTime() > t)
      .sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt))[0];
    const nextInfo = next ? { code: next.code, startAt: next.startAt } : null;
    if (arrived) return { ...s, state: new Date(arrived.endAt).getTime() < t ? "overstay" : "occupied", current: arrived, next: nextInfo };
    if (s.blocked) return { ...s, state: "blocked", current: null, next: nextInfo };
    const arriving = mine.find(
      (b) => b.status === "confirmed" && new Date(b.startAt).getTime() - RULES.earlyCheckInMin * MIN <= t && t <= new Date(b.arriveBy).getTime(),
    );
    if (arriving) return { ...s, state: "arriving", current: arriving, next: nextInfo };
    const held = mine.find((b) => b.status === "pending_payment" && new Date(b.startAt).getTime() - 60 * MIN <= t);
    if (held) return { ...s, state: "held", current: held, next: nextInfo };
    const soon = mine.find((b) => b.status === "confirmed" && new Date(b.startAt).getTime() - 60 * MIN <= t);
    if (soon) return { ...s, state: "upcoming", current: soon, next: nextInfo };
    return { ...s, state: "free", current: null, next: nextInfo };
  });

  return {
    mall,
    now: now.toISOString(),
    spots: board,
    today: todays,
    issues,
    events: events.map((e) => ({
      id: Number(e.id),
      action: String(e.action),
      detail: (e.detail as string) ?? null,
      actor: String(e.actor),
      createdAt: iso(e.created_at)!,
      spotCode: (e.spot_code as string) ?? null,
    })),
    stats: {
      free: board.filter((b) => b.state === "free").length,
      occupied: board.filter((b) => b.state === "occupied" || b.state === "overstay").length,
      reserved: board.filter((b) => ["arriving", "upcoming", "held"].includes(b.state)).length,
      blocked: board.filter((b) => b.state === "blocked").length,
      revenueTodayPaise: Number(rev?.paid ?? 0),
      noShowsToday: todays.filter((b) => b.status === "no_show").length,
    },
  };
}

/** Finds a booking from a scanned QR (pass token) or a typed code like RP-7K3Q9. */
export async function lookupPass(input: string, mallSlug?: string) {
  await sweep(true);
  const raw = (input ?? "").trim();
  const token = raw.startsWith("RPASS:") ? raw.slice(6) : raw;
  const code = raw.toUpperCase().replace(/\s+/g, "").replace(/^RP-?/, "RP-");
  const db = await getDb();
  const rows = await db.query(`${BOOKING_SELECT} where b.pass_token=$1 or b.code=$2`, [token, code]);
  if (!rows[0]) throw new ApiError(404, "PASS_NOT_FOUND", "No booking matches this pass.");
  const [b] = await toBookings(db, rows);
  const wrongMall = mallSlug && b.mall.slug !== mallSlug;
  return { booking: b, wrongMall: Boolean(wrongMall) };
}

async function loadForOperator(q: Queryable, id: string) {
  const [b] = await q.query(`select b.*, s.code as spot_code, m.timezone as tz from bookings b join spots s on s.id=b.spot_id join malls m on m.id=b.mall_id where b.id=$1 for update of b`, [id]);
  if (!b) throw new ApiError(404, "BOOKING_NOT_FOUND", "Booking not found.");
  return b;
}

export async function checkIn(op: AppUser, bookingId: string) {
  await sweep(true);
  const db = await getDb();
  await db.tx(async (q) => {
    const b = await loadForOperator(q, bookingId);
    if (b.status === "arrived") throw new ApiError(409, "ALREADY_IN", "This car is already checked in.");
    if (b.status === "pending_payment") throw new ApiError(409, "NOT_PAID", "This booking hasn't been paid yet.");
    if (b.status !== "confirmed") throw new ApiError(409, "NOT_VALID", `This pass is not valid (${String(b.status).replace("_", " ")}).`);
    const start = new Date(b.start_at as string).getTime();
    if (Date.now() < start - RULES.earlyCheckInMin * MIN)
      throw new ApiError(409, "TOO_EARLY", `Too early: this booking starts at ${fmtTime(new Date(start), String(b.tz))}. Check-in opens ${RULES.earlyCheckInMin} min before.`);
    const [still] = await q.query(`select code from bookings where spot_id=$1 and status='arrived' and id<>$2`, [b.spot_id, bookingId]);
    if (still) throw new ApiError(409, "SPOT_OCCUPIED", `Spot ${b.spot_code} still shows ${still.code} as parked. Mark it vacated first, or move this booking to another spot.`);
    await q.query(`update bookings set status='arrived', arrived_at=now(), checked_in_by=$2, updated_at=now() where id=$1`, [bookingId, actorLabel(op)]);
    await log(q, { mallId: b.mall_id as string, bookingId, spotId: b.spot_id as string, actor: actorLabel(op), action: "checked_in", detail: `${b.code}: ${formatVehicle(String(b.vehicle_number))} parked in ${b.spot_code}` });
  });
  return getBooking(op, bookingId);
}

export async function vacate(op: AppUser, bookingId: string, confirmedEmpty: boolean) {
  if (!confirmedEmpty) throw new ApiError(422, "CONFIRM_EMPTY", "Check the spot is empty, then confirm.");
  const db = await getDb();
  await db.tx(async (q) => {
    const b = await loadForOperator(q, bookingId);
    if (b.status !== "arrived") throw new ApiError(409, "NOT_PARKED", "This booking isn't checked in.");
    await q.query(`update bookings set status='completed', vacated_at=now(), vacated_by=$2, updated_at=now() where id=$1`, [bookingId, actorLabel(op)]);
    await log(q, { mallId: b.mall_id as string, bookingId, spotId: b.spot_id as string, actor: actorLabel(op), action: "vacated", detail: `${b.code}: ${b.spot_code} checked empty and freed` });
  });
  return { ok: true };
}

export async function releaseNoShow(op: AppUser, bookingId: string) {
  const db = await getDb();
  await db.tx(async (q) => {
    const b = await loadForOperator(q, bookingId);
    if (b.status !== "confirmed") throw new ApiError(409, "NOT_VALID", "Only a booking that hasn't arrived can be released.");
    if (Date.now() < new Date(b.start_at as string).getTime() + RULES.noShowGraceMin * MIN)
      throw new ApiError(409, "TOO_EARLY", `The customer has until ${RULES.noShowGraceMin} min after the start time.`);
    await q.query(`update bookings set status='no_show', updated_at=now() where id=$1`, [bookingId]);
    await log(q, { mallId: b.mall_id as string, bookingId, spotId: b.spot_id as string, actor: actorLabel(op), action: "no_show", detail: `${b.code}: released by operator` });
  });
  return { ok: true };
}

export async function setBlocked(op: AppUser, spotId: string, blocked: boolean, reason?: string) {
  const db = await getDb();
  return db.tx(async (q) => {
    const [s] = await q.query(`select * from spots where id=$1 for update`, [spotId]);
    if (!s) throw new ApiError(404, "SPOT_NOT_FOUND", "Spot not found.");
    await q.query(`update spots set blocked=$2, blocked_reason=$3 where id=$1`, [spotId, blocked, blocked ? (reason?.trim() || "Blocked by operator") : null]);
    const [{ n }] = await q.query<{ n: number }>(`select count(*)::int as n from bookings where spot_id=$1 and status in ('confirmed','pending_payment') and end_at > now()`, [spotId]);
    await log(q, { mallId: s.mall_id as string, spotId, actor: actorLabel(op), action: blocked ? "blocked" : "unblocked", detail: `${s.code}${blocked && reason ? `: ${reason}` : ""}` });
    return { ok: true, affectedBookings: blocked ? n : 0 };
  });
}

/** Moves a booking to another free spot of the same vehicle type (e.g. someone is parked in the booked spot). */
export async function reassign(op: AppUser, bookingId: string, targetSpotId: string) {
  const db = await getDb();
  await db.tx(async (q) => {
    const b = await loadForOperator(q, bookingId);
    if (!["confirmed", "arrived", "pending_payment"].includes(String(b.status))) throw new ApiError(409, "NOT_ACTIVE", "Only active bookings can be moved.");
    const [t] = await q.query(`select * from spots where id=$1 and mall_id=$2`, [targetSpotId, b.mall_id]);
    if (!t) throw new ApiError(404, "SPOT_NOT_FOUND", "Target spot not found.");
    if (t.blocked) throw new ApiError(409, "SPOT_BLOCKED", `${t.code} is blocked.`);
    if (t.vehicle_type !== b.vehicle_type) throw new ApiError(409, "WRONG_TYPE", `${t.code} is a ${t.vehicle_type} spot.`);
    if (b.status === "arrived") {
      const [occ] = await q.query(`select code from bookings where spot_id=$1 and status='arrived'`, [targetSpotId]);
      if (occ) throw new ApiError(409, "SPOT_OCCUPIED", `${t.code} is occupied.`);
    }
    try {
      await q.query(`savepoint mv`);
      await q.query(`update bookings set spot_id=$2, updated_at=now(), issue_status=case when issue_status='open' then 'resolved' else issue_status end,
                     issue_resolution=case when issue_status='open' then $3 else issue_resolution end where id=$1`, [bookingId, targetSpotId, `Moved to ${t.code}`]);
      await q.query(`release savepoint mv`);
    } catch (e) {
      if (!isPgError(e, OVERLAP)) throw e;
      await q.query(`rollback to savepoint mv`);
      throw new ApiError(409, "SPOT_TAKEN", `${t.code} is booked during this time.`);
    }
    await log(q, { mallId: b.mall_id as string, bookingId, spotId: targetSpotId, actor: actorLabel(op), action: "reassigned", detail: `${b.code}: moved ${b.spot_code} → ${t.code}` });
  });
  return getBooking(op, bookingId);
}

export async function resolveIssue(op: AppUser, bookingId: string, resolution: string) {
  const text = (resolution ?? "").trim().slice(0, 500) || "Resolved";
  const db = await getDb();
  await db.tx(async (q) => {
    const b = await loadForOperator(q, bookingId);
    await q.query(`update bookings set issue_status='resolved', issue_resolution=$2, updated_at=now() where id=$1`, [bookingId, text]);
    await log(q, { mallId: b.mall_id as string, bookingId, spotId: b.spot_id as string, actor: actorLabel(op), action: "issue_resolved", detail: `${b.code}: ${text}` });
  });
  return { ok: true };
}

export async function markRefunded(op: AppUser, bookingId: string) {
  const db = await getDb();
  const rows = await db.query(`update payments set status='refunded', refunded_at=now(), note=coalesce(note,'') || ', refunded manually by operator' where booking_id=$1 and status='refund_due' returning id`, [bookingId]);
  await log(db, { bookingId, actor: actorLabel(op), action: "refunded", detail: `${rows.length} payment(s) marked refunded` });
  return { ok: true };
}

// ───────────────────────────── mall admin ─────────────────────────────

export type MallInput = Omit<Mall, "id"> & { id?: string };

export async function saveMall(op: AppUser, input: MallInput) {
  const db = await getDb();
  const slug = input.slug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug) throw new ApiError(422, "BAD_SLUG", "Give the place a short URL name.");
  if (input.closeMinute <= input.openMinute) throw new ApiError(422, "BAD_HOURS", "Closing time must be after opening time.");
  const id = input.id ?? `mall_${slug.replace(/-/g, "_")}`;
  const params = [id, slug, input.name.trim(), input.area, input.city, input.address, input.mapsQuery, input.arrivalNote, input.sectionLabel, input.lat, input.lng, input.timezone || "Asia/Kolkata", input.openMinute, input.closeMinute, input.ratePaisePerHour, input.maxHours, input.active];
  try {
    await db.query(
      `insert into malls (id, slug, name, area, city, address, maps_query, arrival_note, section_label, lat, lng, timezone, open_minute, close_minute, rate_paise_per_hour, max_hours, active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       on conflict (id) do update set slug=excluded.slug, name=excluded.name, area=excluded.area, city=excluded.city, address=excluded.address,
         maps_query=excluded.maps_query, arrival_note=excluded.arrival_note, section_label=excluded.section_label, lat=excluded.lat, lng=excluded.lng,
         timezone=excluded.timezone, open_minute=excluded.open_minute, close_minute=excluded.close_minute,
         rate_paise_per_hour=excluded.rate_paise_per_hour, max_hours=excluded.max_hours, active=excluded.active`,
      params,
    );
  } catch (e) {
    if (isPgError(e, "23505")) throw new ApiError(409, "SLUG_TAKEN", "Another place already uses that URL name.");
    throw e;
  }
  await log(db, { mallId: id, actor: actorLabel(op), action: input.id ? "mall_updated" : "mall_created", detail: input.name });
  return getMall(slug);
}

export async function addRow(op: AppUser, mallId: string, row: { label: string; name: string; count: number; vehicleType: VehicleType }) {
  const label = row.label.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2);
  if (!label) throw new ApiError(422, "BAD_ROW", "Row label must be a letter, e.g. D.");
  if (!Number.isInteger(row.count) || row.count < 1 || row.count > 40) throw new ApiError(422, "BAD_COUNT", "A row can have 1–40 spots.");
  const db = await getDb();
  await db.tx(async (q) => {
    const [{ maxpos }] = await q.query<{ maxpos: number }>(`select coalesce(max(position),0)::int as maxpos from spots where mall_id=$1 and row_label=$2`, [mallId, label]);
    for (let i = 1; i <= row.count; i++) {
      const pos = maxpos + i;
      await q.query(`insert into spots (id, mall_id, code, row_label, row_name, position, vehicle_type) values ($1,$2,$3,$4,$5,$6,$7)`, [
        `${mallId}:${label}${pos}`,
        mallId,
        `${label}${pos}`,
        label,
        row.name.trim(),
        pos,
        row.vehicleType,
      ]);
    }
    await log(q, { mallId, actor: actorLabel(op), action: "spots_added", detail: `Row ${label}: +${row.count} ${row.vehicleType} spot(s)` });
  });
  return getSpots(mallId);
}
