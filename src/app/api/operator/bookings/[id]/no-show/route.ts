import { handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { releaseNoShow } from "@/lib/parking";

export const POST = handler(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return await releaseNoShow(await requireOperator(), id);
});
