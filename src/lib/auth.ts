import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { csvEnv, devAuthEnabled, supabaseConfigured } from "./config";
import { normalizePhone } from "./validate";
import { ApiError } from "./http";

export type AppUser = {
  id: string;
  email: string | null;
  phone: string | null; // +91XXXXXXXXXX
  name: string | null;
  provider: "google" | "dev";
  isOperator: boolean;
};

export const DEV_COOKIE = "rp_dev_session";

function devSecret() {
  return process.env.DEV_AUTH_SECRET || "local-dev-only-secret";
}

function sign(payload: string) {
  return crypto.createHmac("sha256", devSecret()).update(payload).digest("base64url");
}

export function makeDevSession(input: { email?: string | null; phone?: string | null; name?: string | null }) {
  const body = Buffer.from(JSON.stringify({ email: input.email ?? null, phone: input.phone ?? null, name: input.name ?? null })).toString("base64url");
  return `${body}.${sign(body)}`;
}

function readDevSession(value: string | undefined) {
  if (!value) return null;
  const [body, sig] = value.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  if (expected.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString()) as { email: string | null; phone: string | null; name: string | null };
  } catch {
    return null;
  }
}

export function isOperatorIdentity(email: string | null, phone: string | null) {
  const emails = csvEnv("OPERATOR_EMAILS");
  const phones = csvEnv("OPERATOR_PHONES").map((p) => normalizePhone(p)).filter(Boolean);
  return Boolean((email && emails.includes(email.toLowerCase())) || (phone && phones.includes(phone)));
}

export async function getUser(): Promise<AppUser | null> {
  if (supabaseConfigured()) {
    const { supabaseServer } = await import("./supabase/server");
    const sb = await supabaseServer();
    const { data } = await sb.auth.getUser();
    const u = data.user;
    if (!u) return null;
    const email = u.email ?? null;
    const phone = u.phone ? normalizePhone(u.phone) : null;
    const meta = (u.user_metadata ?? {}) as { full_name?: string; name?: string };
    return {
      id: u.id,
      email,
      phone,
      name: meta.full_name ?? meta.name ?? null,
      provider: "google",
      isOperator: isOperatorIdentity(email, phone),
    };
  }
  if (!devAuthEnabled()) return null;
  const s = readDevSession((await cookies()).get(DEV_COOKIE)?.value);
  if (!s?.email) return null;
  const key = (s.email ?? s.phone ?? "").toLowerCase();
  return {
    id: "dev_" + crypto.createHash("sha256").update(key).digest("hex").slice(0, 20),
    email: s.email,
    phone: s.phone,
    name: s.name,
    provider: "dev",
    isOperator: isOperatorIdentity(s.email, s.phone),
  };
}

export async function requireUser() {
  const u = await getUser();
  if (!u) throw new ApiError(401, "SIGN_IN_REQUIRED", "Please sign in first.");
  return u;
}

export async function requireOperator() {
  const u = await requireUser();
  if (!u.isOperator) throw new ApiError(403, "NOT_OPERATOR", "This account isn't an operator.");
  return u;
}

/** Name used in the audit log for an operator action. */
export function actorLabel(u: AppUser) {
  return u.email ?? u.phone ?? u.id;
}
