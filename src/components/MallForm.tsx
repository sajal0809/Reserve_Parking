"use client";
import { useState } from "react";
import { api, ClientError } from "@/lib/client";
import type { Mall } from "@/lib/types";
import { Button, Field, Input, Notice, Sheet } from "./ui";

const toTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fromTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

export function MallForm({ mall, onClose, onSaved }: { mall?: Mall; onClose: () => void; onSaved: (m: Mall) => void }) {
  const [f, setF] = useState({
    name: mall?.name ?? "",
    slug: mall?.slug ?? "",
    area: mall?.area ?? "",
    city: mall?.city ?? "",
    address: mall?.address ?? "",
    mapsQuery: mall?.mapsQuery ?? "",
    sectionLabel: mall?.sectionLabel ?? "",
    arrivalNote: mall?.arrivalNote ?? "",
    open: toTime(mall?.openMinute ?? 600),
    close: toTime(mall?.closeMinute ?? 1380),
    rate: String((mall?.ratePaisePerHour ?? 1000) / 100),
    maxHours: String(mall?.maxHours ?? 8),
    active: mall?.active ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { mall: saved } = await api<{ mall: Mall }>("/api/operator/malls", {
        body: {
          id: mall?.id,
          name: f.name,
          slug: f.slug || f.name,
          area: f.area,
          city: f.city,
          address: f.address,
          mapsQuery: f.mapsQuery,
          sectionLabel: f.sectionLabel || "Reserved section",
          arrivalNote: f.arrivalNote,
          lat: mall?.lat ?? null,
          lng: mall?.lng ?? null,
          timezone: mall?.timezone ?? "Asia/Kolkata",
          openMinute: fromTime(f.open),
          closeMinute: f.close === "00:00" ? 1440 : fromTime(f.close),
          ratePaisePerHour: Math.round(Number(f.rate) * 100),
          maxHours: Number(f.maxHours),
          active: f.active,
        },
      });
      onSaved(saved);
    } catch (err) {
      setError((err as ClientError).message);
      setBusy(false);
    }
  }

  return (
    <Sheet open wide title={mall ? `Edit ${mall.name}` : "Add a place"} onClose={onClose}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <Input value={f.name} onChange={set("name")} required />
        </Field>
        <Field label="Web address name" hint="Used in the link, e.g. gardens-galleria">
          <Input value={f.slug} onChange={set("slug")} placeholder="auto from name" />
        </Field>
        <Field label="Area">
          <Input value={f.area} onChange={set("area")} placeholder="Sector 38A" />
        </Field>
        <Field label="City">
          <Input value={f.city} onChange={set("city")} placeholder="Noida" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Full address">
            <Input value={f.address} onChange={set("address")} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Google Maps search for the parking entrance" hint="What drivers should navigate to, e.g. 'DLF Mall of India Gate 2 parking'">
            <Input value={f.mapsQuery} onChange={set("mapsQuery")} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Where the reserved section is">
            <Input value={f.sectionLabel} onChange={set("sectionLabel")} placeholder="Basement B1, near the lifts" />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Arrival instructions">
            <textarea
              className="min-h-24 w-full rounded-[var(--radius-control)] border border-kerb-strong bg-slab p-3 text-[15px] focus:border-sign focus:outline-none"
              value={f.arrivalNote}
              onChange={set("arrivalNote")}
            />
          </Field>
        </div>
        <Field label="Bookings from">
          <Input type="time" step={1800} value={f.open} onChange={set("open")} />
        </Field>
        <Field label="Bookings until">
          <Input type="time" step={1800} value={f.close} onChange={set("close")} />
        </Field>
        <Field label="Rate per hour (₹)">
          <Input inputMode="decimal" value={f.rate} onChange={set("rate")} />
        </Field>
        <Field label="Longest booking (hours)">
          <Input inputMode="numeric" value={f.maxHours} onChange={set("maxHours")} />
        </Field>
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" className="size-4 accent-[#5ab9fc]" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          Taking bookings
        </label>
        {error && <Notice tone="error" className="sm:col-span-2">{error}</Notice>}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" busy={busy}>
            {mall ? "Save changes" : "Add place"}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

export function AddRowForm({ slug, onClose, onSaved }: { slug: string; onClose: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState("");
  const [name, setName] = useState("");
  const [count, setCount] = useState("5");
  const [type, setType] = useState<"car" | "bike">("car");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet open title="Add bays" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api(`/api/operator/malls/${slug}/rows`, { body: { label, name, count: Number(count), vehicleType: type } });
            onSaved();
          } catch (err) {
            setError((err as ClientError).message);
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-ink-soft">Adds bays to a row. Use an existing row letter to extend it, or a new letter for a new row.</p>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Row letter">
            <Input value={label} onChange={(e) => setLabel(e.target.value.toUpperCase())} maxLength={2} placeholder="D" required />
          </Field>
          <Field label="Number of bays">
            <Input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
        </div>
        <Field label="Row name" hint="Optional, e.g. 'Near lifts'">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="flex gap-4">
          {(["car", "bike"] as const).map((t) => (
            <label key={t} className="flex items-center gap-2">
              <input type="radio" name="vt" className="accent-[#5ab9fc]" checked={type === t} onChange={() => setType(t)} />
              {t === "car" ? "Car bays" : "Two-wheeler bays"}
            </label>
          ))}
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={busy}>
          Add bays
        </Button>
      </form>
    </Sheet>
  );
}
