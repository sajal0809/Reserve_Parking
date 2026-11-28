"use client";
import clsx from "clsx";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";

export type BayTone = "free" | "selected" | "taken" | "mine" | "blocked" | "cone" | "cone-alert" | "car" | "car-alert";

export type MapBay = {
  id: string;
  code: string;
  rowLabel: string;
  rowName: string;
  position: number;
  vehicleType: "car" | "bike";
  tone: BayTone;
  caption?: string;
  label?: string; // accessible description
  disabled?: boolean;
  dim?: boolean; // not relevant right now (e.g. bike bays while booking a car)
};

/** Top-down car, drawn for this app. */
function CarTop({ alert }: { alert?: boolean }) {
  return (
    <svg viewBox="0 0 40 72" className="h-[52px] w-auto drop-shadow" aria-hidden>
      <rect x="3" y="2" width="34" height="68" rx="11" fill={alert ? "#c62f2f" : "#8d99a6"} />
      <rect x="7" y="16" width="26" height="12" rx="3" fill="#1f2a33" opacity=".85" />
      <rect x="7" y="48" width="26" height="9" rx="3" fill="#1f2a33" opacity=".75" />
      <rect x="9" y="30" width="22" height="16" rx="3" fill="#fff" opacity=".18" />
      <rect x="5" y="4" width="7" height="4" rx="2" fill="#fff6c9" />
      <rect x="28" y="4" width="7" height="4" rx="2" fill="#fff6c9" />
    </svg>
  );
}

function BikeTop() {
  return (
    <svg viewBox="0 0 20 60" className="h-[42px] w-auto" aria-hidden>
      <rect x="7" y="2" width="6" height="14" rx="3" fill="#1f2a33" />
      <rect x="4" y="16" width="12" height="26" rx="5" fill="#8d99a6" />
      <rect x="7" y="42" width="6" height="16" rx="3" fill="#1f2a33" />
      <rect x="1" y="18" width="18" height="3" rx="1.5" fill="#5f6b76" />
    </svg>
  );
}

/** Traffic cone: the physical thing the attendant moves for you. */
function Cone({ pulse }: { pulse?: boolean }) {
  return (
    <svg viewBox="0 0 32 36" className={clsx("h-7 w-auto", pulse && "animate-pulse")} aria-hidden>
      <path d="M12 3h8l7 26H5z" fill="#ee6420" />
      <path d="M10.6 11h10.8l1.4 5H9.2zM8.4 19h15.2l1.4 5H7z" fill="#fff" />
      <rect x="2" y="29" width="28" height="5" rx="1.5" fill="#c94d12" />
    </svg>
  );
}

function Bay({ bay, facing, onSelect }: { bay: MapBay; facing: "up" | "down"; onSelect?: (b: MapBay) => void }) {
  const clickable = Boolean(onSelect) && !bay.disabled;
  const inner: ReactNode = (
    <>
      <span
        className={clsx(
          "pointer-events-none absolute left-0 right-0 text-center font-mono font-medium",
          facing === "down" ? "bottom-2" : "top-2",
          bay.vehicleType === "bike" ? "text-[13px]" : "text-base",
          bay.tone === "selected" ? "text-[#0f141c]" : bay.tone === "mine" ? "text-marking" : "text-white/90",
        )}
      >
        {bay.code}
      </span>
      <span className={clsx("pointer-events-none absolute inset-x-0 top-1/2 flex items-center justify-center", "-translate-y-1/2")}>
        {(bay.tone === "taken" || bay.tone === "car" || bay.tone === "car-alert") &&
          (bay.vehicleType === "bike" ? <BikeTop /> : <CarTop alert={bay.tone === "car-alert"} />)}
        {(bay.tone === "cone" || bay.tone === "cone-alert") && <Cone pulse={bay.tone === "cone-alert"} />}
      </span>
      {bay.caption && (
        <span
          className={clsx(
            "pointer-events-none absolute inset-x-1 truncate text-center font-mono text-[11px] leading-none",
            facing === "down" ? "top-2" : "bottom-2",
            bay.tone === "selected" ? "text-[#0f141c]/80" : "text-white/70",
          )}
        >
          {bay.caption}
        </span>
      )}
    </>
  );
  const cls = clsx(
    "bay relative shrink-0 transition-colors duration-150",
    bay.vehicleType === "bike" ? "h-[84px] min-w-[44px] max-w-[64px] flex-1" : "h-[104px] min-w-[64px] max-w-[112px] flex-1",
    bay.dim && "opacity-35",
    bay.tone === "selected" && "bg-marking",
    bay.tone === "mine" && "bg-marking/15",
    bay.tone === "blocked" && "bay-blocked",
    bay.tone === "cone-alert" && "bg-cone/25",
    bay.tone === "car-alert" && "bg-stop/25",
    clickable && "cursor-pointer",
    clickable && bay.tone !== "selected" && "hover:bg-white/10",
  );
  return clickable ? (
    <button type="button" data-facing={facing} className={cls} onClick={() => onSelect!(bay)} aria-pressed={bay.tone === "selected"} aria-label={bay.label ?? bay.code}>
      {inner}
    </button>
  ) : (
    <div data-facing={facing} className={cls} role="img" aria-label={bay.label ?? bay.code}>
      {inner}
    </div>
  );
}

function Aisle({ label }: { label?: string }) {
  return (
    <div className="flex h-12 items-center gap-3 pr-1">
      <ArrowRight className="size-4 shrink-0 text-white/50" aria-hidden />
      <div className="aisle-line flex-1 opacity-80" />
      {label && <span className="font-mono text-[11px] text-white/45">{label}</span>}
      <div className="aisle-line w-16 opacity-80" />
      <ArrowRight className="size-4 shrink-0 text-white/50" aria-hidden />
    </div>
  );
}

/**
 * Top-down view of the reserved section: rows face each other across drive aisles,
 * the way the bays are painted on the floor.
 */
export function ParkingMap({ bays, onSelect, entryLabel = "Entry", footer }: { bays: MapBay[]; onSelect?: (b: MapBay) => void; entryLabel?: string; footer?: ReactNode }) {
  const rows = Array.from(new Set(bays.map((b) => b.rowLabel))).sort();
  return (
    <div className="asphalt overflow-hidden rounded-[var(--radius-card)] text-white">
      <div className="flex items-center justify-between gap-4 px-4 pt-4 text-xs text-white/60">
        <span className="inline-flex items-center gap-2">
          <span className="rounded-[4px] bg-go px-1 py-0.5 font-mono text-[11px] font-medium leading-none text-white">IN</span> {entryLabel}
        </span>
        <span className="hidden sm:inline">Lifts and pedestrian exit</span>
      </div>
      <div className="overflow-x-auto px-4 pb-4 pt-2">
        <div>
          {rows.map((label, i) => {
            const rowBays = bays.filter((b) => b.rowLabel === label).sort((a, b) => a.position - b.position);
            const facing = i % 2 === 0 ? "down" : "up";
            return (
              <div key={label}>
                {facing === "down" && i > 0 && <div className="h-4" />}
                <div className="mb-2 mt-2 flex items-baseline gap-2 text-xs text-white/55">
                  <span className="font-medium text-white/85">Row {label}</span>
                  <span>{rowBays[0]?.rowName}</span>
                  
                </div>
                <div className="flex w-full pr-[2px]">
                  {rowBays.map((b) => (
                    <Bay key={b.id} bay={b} facing={facing} onSelect={onSelect} />
                  ))}
                </div>
                {facing === "down" && <Aisle label="Drive aisle" />}
              </div>
            );
          })}
        </div>
      </div>
      {footer && <div className="border-t border-white/10 px-4 py-3 text-xs text-white/55">{footer}</div>}
    </div>
  );
}

export function MapLegend({ items }: { items: { tone: BayTone; label: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-ink-soft">
      {items.map((it) => (
        <li key={it.label} className="inline-flex items-center gap-2">
          <span
            className={clsx(
              "inline-block h-4 w-5 rounded-[4px] border-2",
              it.tone === "free" && "border-asphalt bg-white",
              it.tone === "selected" && "border-marking bg-marking",
              it.tone === "mine" && "border-marking bg-marking-wash",
              (it.tone === "taken" || it.tone === "car") && "border-[#8d99a6] bg-[#8d99a6]",
              it.tone === "car-alert" && "border-stop bg-stop",
              (it.tone === "cone" || it.tone === "cone-alert") && "border-cone bg-cone",
              it.tone === "blocked" && "bay-blocked border-marking bg-asphalt",
            )}
          />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
