"use client";
import { MapPin, Navigation } from "lucide-react";

export function directionsUrl(query: string) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}&travelmode=driving`;
}

/** Directions to the parking entrance + how to find the reserved section. */
export function Directions({ mall, open = false }: { mall: { name: string; address: string; mapsQuery: string; arrivalNote: string; sectionLabel: string }; open?: boolean }) {
  const q = mall.mapsQuery || mall.address || mall.name;
  return (
    <details open={open} className="group rounded-[var(--radius-card)] border border-kerb bg-slab">
      <summary className="flex h-12 cursor-pointer list-none items-center gap-3 px-4 font-medium [&::-webkit-details-marker]:hidden">
        <MapPin className="size-4 text-ink-muted" aria-hidden />
        <span>Directions and where to park</span>
        <span className="ml-auto text-sm font-normal text-ink-muted group-open:hidden">Show</span>
        <span className="ml-auto hidden text-sm font-normal text-ink-muted group-open:inline">Hide</span>
      </summary>
      <div className="grid gap-4 border-t border-kerb p-4 md:grid-cols-[1.2fr_1fr]">
        <iframe
          title={`Map of ${mall.name}`}
          className="aspect-[16/10] w-full rounded-[var(--radius-control)] border border-kerb"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          src={`https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed`}
        />
        <div className="space-y-3 text-[15px] leading-6">
          <p className="text-ink-soft">{mall.address}</p>
          <p>
            <span className="font-medium">Reserved section: </span>
            {mall.sectionLabel}
          </p>
          <p>{mall.arrivalNote}</p>
          <a
            href={directionsUrl(q)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-kerb-strong bg-slab px-4 font-medium text-ink transition-colors hover:bg-raised"
          >
            <Navigation className="size-4" aria-hidden /> Open in Google Maps
          </a>
        </div>
      </div>
    </details>
  );
}
