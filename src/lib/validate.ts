/** Input normalisation shared by client and server. */

/** Indian mobile → '+91XXXXXXXXXX', or null if invalid. */
export function normalizePhone(input: string): string | null {
  const digits = (input ?? "").replace(/[^\d+]/g, "");
  let d = digits.replace(/^\+/, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (!/^[6-9]\d{9}$/.test(d)) return null;
  return `+91${d}`;
}

/** Indian registration number → 'DL3CAB1234' (no spaces), or null if it doesn't look like one. Accepts BH series. */
export function normalizeVehicle(input: string): string | null {
  const v = (input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(v) && v.length >= 6 && v.length <= 11) return v;
  if (/^\d{2}BH\d{4}[A-Z]{1,2}$/.test(v)) return v;
  return null;
}

/** 'DL3CAB1234' → 'DL 3C AB 1234' for display. */
export function formatVehicle(v: string) {
  const bh = v.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
  if (bh) return `${bh[1]} ${bh[2]} ${bh[3]} ${bh[4]}`;
  const m = v.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/);
  if (!m) return v;
  return [m[1], m[2], m[3], m[4]].filter(Boolean).join(" ");
}

export function normalizeName(input: string): string | null {
  const n = (input ?? "").replace(/\s+/g, " ").trim();
  return n.length >= 2 && n.length <= 60 ? n : null;
}

export function formatPhone(p: string) {
  const m = p.match(/^\+91(\d{5})(\d{5})$/);
  return m ? `+91 ${m[1]} ${m[2]}` : p;
}
