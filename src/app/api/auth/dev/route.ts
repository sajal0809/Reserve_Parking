import { z } from "zod";
import { cookies } from "next/headers";
import { ApiError, body, handler } from "@/lib/http";
import { DEV_COOKIE, makeDevSession } from "@/lib/auth";
import { devAuthEnabled } from "@/lib/config";

/** Local-only stand-in for Google sign-in (disabled once Supabase is configured). */
export const POST = handler(async (req) => {
  if (!devAuthEnabled()) throw new ApiError(404, "NOT_FOUND", "Not found.");
  const b = z.object({ email: z.string(), name: z.string().optional() }).parse(await body(req));
  const email = b.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ApiError(422, "BAD_EMAIL", "Enter an email address.");
  (await cookies()).set(DEV_COOKIE, makeDevSession({ email, name: b.name?.trim() || email.split("@")[0] }), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return { ok: true };
});

export const DELETE = handler(async () => {
  (await cookies()).delete(DEV_COOKIE);
  return { ok: true };
});
