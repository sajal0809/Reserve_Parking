import { z } from "zod";
import { ApiError, body, handler } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { markPaid, paymentByOrder } from "@/lib/parking";
import { verifyCheckoutSignature } from "@/lib/razorpay";

/** Called by the browser after Razorpay Checkout succeeds. The signature proves Razorpay really took the money. */
export const POST = handler(async (req) => {
  const user = await requireUser();
  const b = z
    .object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() })
    .parse(await body(req));
  if (!verifyCheckoutSignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature))
    throw new ApiError(400, "BAD_SIGNATURE", "We couldn't verify this payment. If money was deducted, it will be confirmed or refunded automatically.");
  const p = await paymentByOrder(b.razorpay_order_id);
  if (!p || p.user_id !== user.id) throw new ApiError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
  return await markPaid(String(p.id), b.razorpay_payment_id);
});
