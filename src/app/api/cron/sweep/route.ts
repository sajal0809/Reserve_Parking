import { NextResponse } from "next/server";
import { sweep } from "@/lib/parking";

/** Releases expired holds and no-shows. Call every minute from a scheduler with header Authorization: Bearer <CRON_SECRET>. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await sweep(true);
  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}
