"use client";
import { useEffect, useRef, useState } from "react";
import { api, ClientError } from "@/lib/client";
import { rupees } from "@/lib/time";
import { APP_NAME } from "@/lib/brand";
import { Button, Notice, Sheet } from "./ui";

type Checkout = {
  id: string;
  provider: "razorpay" | "mock";
  orderId: string | null;
  amountPaise: number;
  keyId: string | null;
  prefill: { name: string; email: string; contact: string };
};

type RazorpayCtor = new (opts: Record<string, unknown>) => { open(): void; on(evt: string, cb: (r: unknown) => void): void };

function loadRazorpay(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Razorpay failed to load")));
    s.onerror = () => reject(new Error("Couldn't load Razorpay. Check your connection."));
    document.head.appendChild(s);
  });
}

/**
 * Runs one payment. Razorpay Checkout when keys are configured, otherwise a clearly-labelled test screen.
 * Calls onPaid after the server has confirmed the payment.
 */
export function PaymentRunner({ paymentId, description, onPaid, onClose }: { paymentId: string; description: string; onPaid: () => void; onClose: () => void }) {
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const { checkout } = await api<{ checkout: Checkout }>(`/api/payments/${paymentId}/checkout`);
        setCheckout(checkout);
        if (checkout.provider === "razorpay") {
          const Razorpay = await loadRazorpay();
          const rz = new Razorpay({
            key: checkout.keyId,
            order_id: checkout.orderId,
            amount: checkout.amountPaise,
            currency: "INR",
            name: APP_NAME,
            description,
            prefill: checkout.prefill,
            theme: { color: "#5ab9fc" },
            handler: async (resp: Record<string, string>) => {
              try {
                await api("/api/payments/verify", { body: resp });
                onPaid();
              } catch (e) {
                setError((e as ClientError).message);
              }
            },
            modal: { ondismiss: () => onClose() },
          });
          rz.on("payment.failed", (r) => {
            const d = (r as { error?: { description?: string } }).error?.description;
            setError(d ? `Payment failed: ${d}. You can try again.` : "Payment failed. You can try again.");
          });
          rz.open();
        }
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [paymentId, description, onPaid, onClose]);

  if (checkout?.provider === "razorpay" || (!checkout && !error)) {
    return error ? (
      <Sheet open title="Payment" onClose={onClose}>
        <Notice tone="error">{error}</Notice>
      </Sheet>
    ) : null;
  }

  return (
    <Sheet open title="Test payment" onClose={onClose}>
      {error && <Notice tone="error" className="mb-3">{error}</Notice>}
      {checkout && (
        <div className="space-y-4">
          <Notice tone="warn">Razorpay isn&apos;t connected yet, so this screen stands in for it. No money moves.</Notice>
          <div className="flex items-baseline justify-between">
            <span className="text-ink-soft">{description}</span>
            <span className="font-mono text-3xl font-medium">{rupees(checkout.amountPaise)}</span>
          </div>
          <div className="flex gap-2">
            <Button
              variant="go"
              size="lg"
              className="flex-1"
              busy={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api("/api/payments/mock", { body: { paymentId } });
                  onPaid();
                } catch (e) {
                  setError((e as ClientError).message);
                  setBusy(false);
                }
              }}
            >
              Pay {rupees(checkout.amountPaise)} (test)
            </Button>
            <Button variant="secondary" size="lg" onClick={onClose}>
              Not now
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
