import { handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { checkIn } from "@/lib/parking";

export const POST = handler(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return { booking: await checkIn(await requireOperator(), id) };
});
