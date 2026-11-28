import { NextResponse } from "next/server";
import { markPaid, paymentByOrder } from "@/lib/parking";
import { verifyWebhookSignature } from "@/lib/razorpay";

/**
 * Razorpay webhook (set it up in the Razorpay dashboard → Webhooks, events: payment.captured, order.paid).
 * Backup path: confirms payments even if the customer closes the browser before the success screen.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, sig)) return NextResponse.json({ error: "bad signature" }, { status: 400 });
  try {
    const evt = JSON.parse(raw) as { event: string; payload?: { payment?: { entity?: { id: string; order_id: string; status: string } } } };
    const pay = evt.payload?.payment?.entity;
    if ((evt.event === "payment.captured" || evt.event === "order.paid") && pay?.order_id) {
      const p = await paymentByOrder(pay.order_id);
      if (p) await markPaid(String(p.id), pay.id);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[webhook]", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
