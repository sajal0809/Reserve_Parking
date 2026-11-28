import { z } from "zod";
import { body, handler } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { cancelExtension, extendBooking } from "@/lib/parking";

export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { hours } = z.object({ hours: z.number().int() }).parse(await body(req));
  return { booking: await extendBooking(await requireUser(), id, hours) };
});

export const DELETE = handler(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return { booking: await cancelExtension(await requireUser(), id) };
});
