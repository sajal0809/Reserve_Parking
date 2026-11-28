import { z } from "zod";
import { body, handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { listMalls, saveMall } from "@/lib/parking";

export const GET = handler(async () => {
  await requireOperator();
  return { malls: await listMalls(true) };
});

const MallInput = z.object({
  id: z.string().optional(),
  slug: z.string().min(1),
  name: z.string().min(2),
  area: z.string().default(""),
  city: z.string().default(""),
  address: z.string().default(""),
  mapsQuery: z.string().default(""),
  arrivalNote: z.string().default(""),
  sectionLabel: z.string().default("Reserved section"),
  lat: z.number().nullable().default(null),
  lng: z.number().nullable().default(null),
  timezone: z.string().default("Asia/Kolkata"),
  openMinute: z.number().int().min(0).max(1439),
  closeMinute: z.number().int().min(1).max(1440),
  ratePaisePerHour: z.number().int().min(100),
  maxHours: z.number().int().min(1).max(24),
  active: z.boolean().default(true),
});

export const POST = handler(async (req) => {
  const op = await requireOperator();
  return { mall: await saveMall(op, MallInput.parse(await body(req))) };
});
