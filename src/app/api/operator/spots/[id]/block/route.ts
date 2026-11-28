import { z } from "zod";
import { body, handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { setBlocked } from "@/lib/parking";

export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const b = z.object({ blocked: z.boolean(), reason: z.string().optional() }).parse(await body(req));
  return await setBlocked(await requireOperator(), decodeURIComponent(id), b.blocked, b.reason);
});
