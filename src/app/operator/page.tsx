"use client";
import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { OperatorGate } from "@/components/OperatorGate";
import { MallForm } from "@/components/MallForm";
import { Button, Notice, Spinner } from "@/components/ui";
import { usePolling } from "@/lib/client";
import type { Mall } from "@/lib/types";
import { fmtMinute, rupees } from "@/lib/time";

function Places() {
  const { data, error, refresh } = usePolling<{ malls: (Mall & { spotCount: number })[] }>("/api/operator/malls", null);
  const [adding, setAdding] = useState(false);
  return (
    <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-medium leading-[1.15]">Your places</h1>
          <p className="mt-2 text-ink-soft">Open a place to check cars in, free bays and handle problems</p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> Add a place
        </Button>
      </div>
      {error && <Notice tone="error" className="mt-4">{error.message}</Notice>}
      {!data && !error && <Spinner />}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.malls.map((m) => (
          <Link key={m.id} href={`/operator/${m.slug}`} className="rounded-[var(--radius-card)] border border-kerb bg-slab p-5 transition-colors hover:border-kerb-strong">
            <div className="flex items-start justify-between gap-2">
              <span className="text-lg font-medium">{m.name}</span>
              {!m.active && <span className="font-mono text-xs text-ink-muted">paused</span>}
            </div>
            <div className="text-ink-soft">
              {m.area}, {m.city}
            </div>
            <div className="mt-4 font-mono text-xs text-ink-muted">
              {m.spotCount} open bays, {rupees(m.ratePaisePerHour)}/hr, {fmtMinute(m.openMinute)} to {fmtMinute(m.closeMinute)}
            </div>
          </Link>
        ))}
      </div>
      {adding && (
        <MallForm
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            refresh();
          }}
        />
      )}
    </main>
  );
}

export default function OperatorHome() {
  return <OperatorGate>{() => <Places />}</OperatorGate>;
}
