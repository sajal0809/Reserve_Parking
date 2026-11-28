import { handler } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { cancelBooking } from "@/lib/parking";

export const POST = handler(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return { booking: await cancelBooking(await requireUser(), id) };
});
