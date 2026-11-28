/** Business rules in one place. Change these to tune the product. */
export const RULES = {
  /** Start times are offered in steps of this many minutes. */
  slotStepMin: 30,
  /** How far ahead a booking can be made. */
  bookAheadDays: 7,
  /** Unpaid holds are released after this many minutes. */
  paymentHoldMin: 10,
  /** A paid booking becomes a no-show (spot released) this many minutes after its start if the operator hasn't checked the car in. */
  noShowGraceMin: 10,
  /** The operator may check a car in this many minutes before its slot starts. */
  earlyCheckInMin: 15,
  /**
   * Extra minutes kept free after every booking. 0 = back-to-back slots allowed (10–11 and 11–12 on the same bay).
   * Raise it (e.g. 10) if late leavers start blocking the next car.
   */
  turnoverBufferMin: 0,
  /** Anti-abuse: unpaid holds per user at once, and live (paid, upcoming/ongoing) bookings per user. */
  maxPendingPerUser: 1,
  maxLivePerUser: 3,
  /**
   * Cancellation charge (kept from what the customer paid). Customers can cancel until they're checked in.
   * Earlier than `lateCancelWindowMin` before the start: `earlyCancelFeePercent`. Within that window: `lateCancelFeePercent`.
   * After the start time: 100% (no refund) — cancelling then just frees the bay for someone else.
   */
  lateCancelWindowMin: 60,
  lateCancelFeePercent: 50,
  earlyCancelFeePercent: 25,
} as const;

/** Cancellation charge % for a booking starting at `startMs`, if cancelled at `nowMs`. */
export function cancelFeePercent(startMs: number, nowMs: number) {
  if (nowMs >= startMs) return 100;
  return startMs - nowMs <= RULES.lateCancelWindowMin * 60_000 ? RULES.lateCancelFeePercent : RULES.earlyCancelFeePercent;
}

export function csvEnv(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function paymentsMode(): "razorpay" | "mock" {
  return process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? "razorpay" : "mock";
}

export function supabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

function devAllowed() {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_DEV_AUTH === "true";
}

/** Simulated Google sign-in: only when Supabase isn't configured (local dev / private preview). */
export function devAuthEnabled() {
  return !supabaseConfigured() && devAllowed();
}
