import { z } from "zod";
import { body, handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { vacate } from "@/lib/parking";

export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { confirmedEmpty } = z.object({ confirmedEmpty: z.boolean() }).parse(await body(req));
  return await vacate(await requireOperator(), id, confirmedEmpty);
});
