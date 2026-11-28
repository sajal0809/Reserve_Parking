import { z } from "zod";
import { body, handler } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { reportIssue } from "@/lib/parking";

export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { note } = z.object({ note: z.string() }).parse(await body(req));
  return { booking: await reportIssue(await requireUser(), id, note) };
});
