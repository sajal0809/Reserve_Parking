import { z } from "zod";
import { body, handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { reassign } from "@/lib/parking";

export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { spotId } = z.object({ spotId: z.string() }).parse(await body(req));
  return { booking: await reassign(await requireOperator(), id, spotId) };
});
