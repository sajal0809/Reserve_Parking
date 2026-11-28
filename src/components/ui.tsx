"use client";
import clsx from "clsx";
import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { LoaderCircle, X } from "lucide-react";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "go";
  size?: "sm" | "md" | "lg";
  busy?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = "primary", size = "md", busy, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || busy}
      className={clsx(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] font-medium",
        "transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out-soft)] active:scale-[0.98]",
        "disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100",
        size === "sm" && "h-8 px-3 text-sm",
        size === "md" && "h-10 px-4 text-[15px]",
        size === "lg" && "h-12 px-5 text-[15px]",
        variant === "primary" && "bg-sign text-sign-ink hover:bg-sign-deep",
        variant === "go" && "bg-ink text-concrete hover:bg-[#cfd5de]",
        variant === "secondary" && "border border-kerb-strong bg-slab text-ink hover:bg-raised",
        variant === "ghost" && "text-ink-soft hover:bg-raised hover:text-ink",
        variant === "danger" && "border border-kerb-strong bg-slab text-stop hover:bg-raised",
        className,
      )}
      {...rest}
    >
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-ink">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-sm text-stop">{error}</span> : hint ? <span className="mt-1 block text-sm text-ink-muted">{hint}</span> : null}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={clsx(
        "h-10 w-full rounded-[var(--radius-control)] border border-kerb-strong bg-slab px-3 text-[15px] text-ink placeholder:text-ink-muted",
        "transition-colors duration-150 focus:border-sign focus:outline-none focus:ring-2 focus:ring-sign/15",
        className,
      )}
      {...rest}
    />
  );
});

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={clsx(
        "m-auto w-[calc(100%-24px)] rounded-[var(--radius-panel)] border border-kerb-strong bg-slab p-0 text-ink shadow-[0_16px_48px_rgba(0,0,0,0.5)]",
        wide ? "max-w-2xl" : "max-w-md",
      )}
    >
      {open && (
        <div className="settle">
          <div className="flex items-center justify-between border-b border-kerb px-5 py-4">
            <h2 className="text-lg font-medium">{title}</h2>
            <button onClick={onClose} className="rounded-md p-1 text-ink-muted transition-colors hover:bg-raised hover:text-ink" aria-label="Close">
              <X className="size-4" />
            </button>
          </div>
          <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
        </div>
      )}
    </dialog>
  );
}

const DOT: Record<string, string> = { info: "bg-sign", warn: "bg-cone", error: "bg-stop", ok: "bg-go" };

/** Quiet note: neutral surface, a small dot carries the meaning. */
export function Notice({ tone = "info", children, className }: { tone?: "info" | "warn" | "error" | "ok"; children: ReactNode; className?: string }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={clsx("flex gap-3 rounded-[var(--radius-control)] bg-raised px-4 py-3 text-sm leading-5", tone === "error" ? "text-stop" : "text-ink", className)}
    >
      <span className={clsx("mt-[6px] size-2 shrink-0 rounded-full", DOT[tone])} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-12 text-ink-muted" role="status">
      <LoaderCircle className="size-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

/** The dealt arc mark (Taste Skill deal), drawn in the accent: the logo on every screen. */
export function ParkSign({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={clsx("text-sign", className)} aria-hidden fill="currentColor">
      <path d="M2.5 21.5V12a9.5 9.5 0 0 1 19 0v9.5h-6V12a3.5 3.5 0 0 0-7 0v9.5z" />
    </svg>
  );
}

/** Status as quiet text with a dot, not a coloured pill. */
export function StatusPill({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    pending_payment: ["Awaiting payment", "bg-cone"],
    confirmed: ["Confirmed", "bg-go"],
    arrived: ["Parked", "bg-sign"],
    completed: ["Completed", "bg-ink-muted"],
    cancelled: ["Cancelled", "bg-ink-muted"],
    no_show: ["Released, no-show", "bg-stop"],
    expired: ["Not paid in time", "bg-ink-muted"],
  };
  const [label, dot] = map[status] ?? [status, "bg-ink-muted"];
  return (
    <span className="inline-flex items-center gap-2 text-sm text-ink-soft">
      <span className={clsx("size-2 rounded-full", dot)} aria-hidden />
      {label}
    </span>
  );
}
