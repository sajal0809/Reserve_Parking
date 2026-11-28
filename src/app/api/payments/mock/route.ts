import { z } from "zod";
import { ApiError, body, handler } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { paymentsMode } from "@/lib/config";
import { getDb } from "@/lib/db";
import { markPaid } from "@/lib/parking";

/** Test-only payment simulator, used when Razorpay keys aren't configured. */
export const POST = handler(async (req) => {
  if (paymentsMode() !== "mock") throw new ApiError(404, "NOT_FOUND", "Not found.");
  const user = await requireUser();
  const { paymentId } = z.object({ paymentId: z.string() }).parse(await body(req));
  const db = await getDb();
  const [p] = await db.query(`select * from payments where id=$1 and user_id=$2 and provider='mock'`, [paymentId, user.id]);
  if (!p) throw new ApiError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
  return await markPaid(paymentId, `mock_${Date.now()}`);
});
