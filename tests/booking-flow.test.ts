/**
 * End-to-end tests of the booking rules against a real (embedded) PostgreSQL.
 * Run: npm test
 */
import assert from "node:assert/strict";
import { getDb } from "../src/lib/db";
import * as P from "../src/lib/parking";
import type { AppUser } from "../src/lib/auth";
import { addDays, localDate, zonedToUtc } from "../src/lib/time";

const TZ = "Asia/Kolkata";
const user = (n: number): AppUser => ({ id: `u${n}`, email: `u${n}@test.in`, phone: null, name: `User ${n}`, provider: "dev", isOperator: false });
const op: AppUser = { id: "op", email: "op@test.in", phone: null, name: "Op", provider: "dev", isOperator: true };
const tomorrow = addDays(localDate(new Date(), TZ), 1);
const at = (h: number, m = 0) => zonedToUtc(tomorrow, h * 60 + m, TZ).toISOString();
const details = { name: "Test Person", phone: "98765 43210", vehicleNumber: "dl 3c ab 1234" };
const GG = "gardens-galleria";
const spot = (code: string) => `mall_gardens_galleria:${code}`;

async function expectError(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e) {
    assert.equal((e as { code?: string }).code, code, `expected ${code}, got ${(e as Error).message}`);
    return e as { extra?: Record<string, unknown> };
  }
  assert.fail(`expected error ${code}`);
}

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log("  ✓", name);
}

async function main() {
  const db = await getDb();
  const mall = await P.getMall(GG);

  await test("all spots start free; bike row is separate", async () => {
    const a = await P.availability(mall, at(12), 2, null);
    assert.equal(a.length, 21);
    assert.ok(a.every((s) => s.state === "free"));
    assert.equal(a.filter((s) => s.vehicleType === "bike").length, 6);
  });

  let b1Id = "";
  await test("booking creates a 10-minute unpaid hold priced at ₹10/hour", async () => {
    const b = await P.createBooking(user(1), { mallSlug: GG, spotId: spot("A1"), start: at(12), hours: 2, ...details });
    b1Id = b.id;
    assert.equal(b.status, "pending_payment");
    assert.equal(b.pendingPayment?.amountPaise, 2000);
    assert.equal(b.vehicleNumber, "DL3CAB1234");
    assert.equal(b.phone, "+919876543210");
    assert.match(b.code, /^RP-[A-Z2-9]{5}$/);
  });

  await test("overlapping booking on the same spot is refused; back-to-back is allowed", async () => {
    await expectError(P.createBooking(user(2), { mallSlug: GG, spotId: spot("A1"), start: at(13), hours: 1, ...details }), "SPOT_TAKEN");
    await expectError(P.createBooking(user(2), { mallSlug: GG, spotId: spot("A1"), start: at(11), hours: 2, ...details }), "SPOT_TAKEN");
    const ok = await P.createBooking(user(2), { mallSlug: GG, spotId: spot("A1"), start: at(14), hours: 1, ...details });
    await P.markPaid(ok.pendingPayment!.id, null);
  });

  await test("a booked hour doesn't block earlier or later hours on that bay", async () => {
    const b = await P.createBooking(user(30), { mallSlug: GG, spotId: spot("A3"), start: at(11), hours: 1, ...details });
    await P.markPaid(b.pendingPayment!.id, null);
    const state = async (h: number, n: number) => (await P.availability(mall, at(h), n, null)).find((s) => s.code === "A3")!;
    assert.equal((await state(10, 1)).state, "free");
    assert.equal((await state(12, 1)).state, "free");
    assert.equal((await state(10, 2)).state, "taken");
    assert.deepEqual((await state(10, 2)).busy, [{ startAt: at(11), endAt: at(12) }]);
  });

  await test('"Now" bookings end on the half-hour grid', async () => {
    const t = new Date(Date.parse(at(15)) + 7 * 60000); // 3:07 pm
    const w = P.checkWindow(mall, t.toISOString(), 1, t);
    assert.equal(w.end.toISOString(), at(16));
  });

  await test("one unpaid hold per customer", async () => {
    await expectError(P.createBooking(user(1), { mallSlug: GG, spotId: spot("A2"), start: at(12), hours: 1, ...details }), "PENDING_EXISTS");
  });

  await test("availability reflects holds (mine vs taken)", async () => {
    const a = await P.availability(mall, at(12, 30), 1, user(1));
    assert.equal(a.find((s) => s.code === "A1")!.state, "mine");
    const b = await P.availability(mall, at(12, 30), 1, user(3));
    assert.equal(b.find((s) => s.code === "A1")!.state, "taken");
  });

  await test("payment confirms the booking and is idempotent", async () => {
    const b = await P.getBooking(user(1), b1Id);
    await P.markPaid(b.pendingPayment!.id, "pay_1");
    await P.markPaid(b.pendingPayment!.id, "pay_1");
    const after = await P.getBooking(user(1), b1Id);
    assert.equal(after.status, "confirmed");
    assert.equal(after.amountPaidPaise, 2000);
    assert.equal(after.pendingPayment, null);
  });

  await test("extension is refused when the next booking is in the way", async () => {
    const e = await expectError(P.extendBooking(user(1), b1Id, 1), "SPOT_BOOKED_AFTER");
    assert.equal(e.extra?.maxHours, 0);
  });

  await test("extension adds hours after payment; unpaid extension rolls back", async () => {
    const b = await P.createBooking(user(3), { mallSlug: GG, spotId: spot("B1"), start: at(12), hours: 1, ...details });
    await P.markPaid(b.pendingPayment!.id, null);
    const ext = await P.extendBooking(user(3), b.id, 2);
    assert.equal(ext.hours, 3);
    assert.equal(ext.pendingPayment?.amountPaise, 2000);
    await P.markPaid(ext.pendingPayment!.id, null);
    const paid = await P.getBooking(user(3), b.id);
    assert.equal(paid.amountPaidPaise, 3000);
    assert.equal(new Date(paid.endAt).toISOString(), at(15));

    const ext2 = await P.extendBooking(user(3), b.id, 1);
    await db.query(`update payments set expires_at = now() - interval '1 minute' where id=$1`, [ext2.pendingPayment!.id]);
    await P.sweep(true);
    const rolled = await P.getBooking(user(3), b.id);
    assert.equal(rolled.hours, 3);
    assert.equal(new Date(rolled.endAt).toISOString(), at(15));
  });

  await test("unpaid hold expires after 10 min; a late payment re-claims the spot if still free", async () => {
    const b = await P.createBooking(user(4), { mallSlug: GG, spotId: spot("C1"), start: at(16), hours: 1, ...details });
    await db.query(`update bookings set hold_expires_at = now() - interval '1 minute' where id=$1`, [b.id]);
    await P.sweep(true);
    assert.equal((await P.getBooking(user(4), b.id)).status, "expired");
    const r = await P.markPaid(b.pendingPayment!.id, null);
    assert.equal(r.status, "paid");
    assert.equal((await P.getBooking(user(4), b.id)).status, "confirmed");
  });

  await test("late payment when the spot was taken → refund", async () => {
    const b = await P.createBooking(user(5), { mallSlug: GG, spotId: spot("C2"), start: at(16), hours: 1, ...details });
    await db.query(`update bookings set hold_expires_at = now() - interval '1 minute' where id=$1`, [b.id]);
    await P.sweep(true);
    const other = await P.createBooking(user(6), { mallSlug: GG, spotId: spot("C2"), start: at(16), hours: 1, ...details });
    await P.markPaid(other.pendingPayment!.id, null);
    const r = await P.markPaid(b.pendingPayment!.id, null);
    assert.equal(r.status, "refund_due");
    const after = await P.getBooking(user(5), b.id);
    assert.equal(after.status, "expired");
    assert.equal(after.refunds[0]?.status, "refunded"); // mock payments refund instantly
  });

  await test("cancelling >1h before start: 25% charge, rest refunded (incl. paid extensions)", async () => {
    const b = await P.createBooking(user(7), { mallSlug: GG, spotId: spot("C3"), start: at(18), hours: 3, ...details });
    await P.markPaid(b.pendingPayment!.id, null);
    const ext = await P.extendBooking(user(7), b.id, 1);
    await P.markPaid(ext.pendingPayment!.id, null);
    const c = await P.cancelBooking(user(7), b.id);
    assert.equal(c.status, "cancelled");
    assert.ok(c.refunds.every((r) => r.status === "refunded"));
    assert.equal(c.refunds.reduce((a, r) => a + r.amountPaise, 0), 3000); // 75% of ₹30 + ₹10
  });

  await test("cancelling within 1h of start: 50% charge", async () => {
    const b = await P.createBooking(user(8), { mallSlug: GG, spotId: spot("C4"), start: at(18), hours: 2, ...details });
    await P.markPaid(b.pendingPayment!.id, null);
    await db.query(`update bookings set start_at = now() + interval '40 minutes', end_at = now() + interval '160 minutes', block_end_at = now() + interval '160 minutes' where id=$1`, [b.id]);
    const c = await P.cancelBooking(user(8), b.id);
    assert.equal(c.refunds[0]?.amountPaise, 1000); // 50% of ₹20
  });

  await test("cancelling after the start time: allowed, no refund, bay freed", async () => {
    const b = await P.createBooking(user(9), { mallSlug: GG, spotId: spot("C5"), start: at(18), hours: 2, ...details });
    await P.markPaid(b.pendingPayment!.id, null);
    await db.query(`update bookings set start_at = now() - interval '5 minutes', end_at = now() + interval '115 minutes', block_end_at = now() + interval '115 minutes' where id=$1`, [b.id]);
    const c = await P.cancelBooking(user(9), b.id);
    assert.equal(c.status, "cancelled");
    assert.equal(c.refunds.length, 0);
  });

  await test("five people grabbing the same spot at once → exactly one wins", async () => {
    const results = await Promise.allSettled(
      [10, 11, 12, 13, 14].map((n) => P.createBooking(user(n), { mallSlug: GG, spotId: spot("A5"), start: at(19), hours: 1, ...details })),
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  });

  await test("validation: bad vehicle, bad phone, outside hours, off-grid time", async () => {
    await expectError(P.createBooking(user(20), { mallSlug: GG, spotId: spot("B5"), start: at(12), hours: 1, ...details, vehicleNumber: "XYZ" }), "BAD_VEHICLE");
    await expectError(P.createBooking(user(20), { mallSlug: GG, spotId: spot("B5"), start: at(12), hours: 1, ...details, phone: "12345" }), "BAD_PHONE");
    await expectError(P.createBooking(user(20), { mallSlug: GG, spotId: spot("B5"), start: at(22), hours: 2, ...details }), "OUTSIDE_HOURS");
    await expectError(P.createBooking(user(20), { mallSlug: GG, spotId: spot("B5"), start: at(12, 10), hours: 1, ...details }), "BAD_TIME");
  });

  await test("operator: check-in window, vacate needs confirmation, no-show after 10 min", async () => {
    const b = await P.createBooking(user(21), { mallSlug: GG, spotId: spot("B2"), start: at(20), hours: 1, ...details });
    await P.markPaid(b.pendingPayment!.id, null);
    await expectError(P.checkIn(op, b.id), "TOO_EARLY");
    // Pretend the slot starts now.
    await db.query(`update bookings set start_at = now() - interval '2 minutes', end_at = now() + interval '58 minutes', block_end_at = now() + interval '68 minutes' where id=$1`, [b.id]);
    const found = await P.lookupPass(b.code.toLowerCase().replace("-", " "), GG);
    assert.equal(found.booking.id, b.id);
    const tokenFound = await P.lookupPass("RPASS:" + (await P.getBooking(user(21), b.id)).passToken);
    assert.equal(tokenFound.booking.id, b.id);
    const inB = await P.checkIn(op, b.id);
    assert.equal(inB.status, "arrived");
    const board = await P.operatorBoard(GG);
    assert.equal(board.spots.find((s) => s.code === "B2")!.state, "occupied");
    await expectError(P.vacate(op, b.id, false), "CONFIRM_EMPTY");
    await P.vacate(op, b.id, true);
    assert.equal((await P.getBooking(user(21), b.id)).status, "completed");

    const n = await P.createBooking(user(22), { mallSlug: GG, spotId: spot("B3"), start: at(20), hours: 1, ...details });
    await P.markPaid(n.pendingPayment!.id, null);
    await db.query(`update bookings set start_at = now() - interval '11 minutes', end_at = now() + interval '49 minutes', block_end_at = now() + interval '59 minutes' where id=$1`, [n.id]);
    await P.sweep(true);
    assert.equal((await P.getBooking(user(22), n.id)).status, "no_show");
  });

  await test("operator: reassign moves a booking and resolves the issue", async () => {
    const b = await P.createBooking(user(23), { mallSlug: GG, spotId: spot("B4"), start: at(12), hours: 1, ...details });
    await P.markPaid(b.pendingPayment!.id, null);
    await P.reportIssue(user(23), b.id, "Someone is parked in my spot");
    await expectError(P.reassign(op, b.id, spot("D1")), "WRONG_TYPE");
    const moved = await P.reassign(op, b.id, spot("B5"));
    assert.equal(moved.spot.code, "B5");
    assert.equal(moved.issueStatus, "resolved");
  });

  await test("blocked spots show as blocked and can't be booked", async () => {
    await P.setBlocked(op, spot("C5"), true, "Pillar repair");
    const a = await P.availability(mall, at(12), 1, null);
    assert.equal(a.find((s) => s.code === "C5")!.state, "blocked");
    await expectError(P.createBooking(user(24), { mallSlug: GG, spotId: spot("C5"), start: at(12), hours: 1, ...details }), "SPOT_TAKEN");
  });

  console.log(`\n${passed} tests passed`);
  process.exit(0);
}

main().catch((e) => {
  console.error("\n✗ FAILED:", e);
  process.exit(1);
});
