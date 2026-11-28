import { handler } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { getBooking } from "@/lib/parking";

export const GET = handler(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return { booking: await getBooking(await requireUser(), id) };
});
