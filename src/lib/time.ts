/** Time-zone helpers. Works for any IANA zone (malls carry their own). Safe on server and client. */

function partsIn(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second };
}

/** Offset (ms) of a time zone from UTC at a given instant. */
function offsetMs(date: Date, timeZone: string) {
  const p = partsIn(date, timeZone);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** 'YYYY-MM-DD' of an instant in a zone. */
export function localDate(date: Date, timeZone: string) {
  const p = partsIn(date, timeZone);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** Minutes since local midnight of an instant in a zone. */
export function localMinute(date: Date, timeZone: string) {
  const p = partsIn(date, timeZone);
  return p.h * 60 + p.min;
}

/** Instant for a local date ('YYYY-MM-DD') + minutes after midnight in a zone. */
export function zonedToUtc(dateStr: string, minute: number, timeZone: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, 0, minute));
  const off1 = offsetMs(guess, timeZone);
  const t = new Date(guess.getTime() - off1);
  const off2 = offsetMs(t, timeZone);
  return off1 === off2 ? t : new Date(guess.getTime() - off2);
}

export function addDays(dateStr: string, n: number) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function fmtTime(date: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(date));
}

export function fmtDay(date: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(new Date(date));
}

export function fmtMinute(minute: number) {
  const h = Math.floor(minute / 60) % 24;
  const m = minute % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function rupees(paise: number) {
  const r = paise / 100;
  return `₹${Number.isInteger(r) ? r : r.toFixed(2)}`;
}
