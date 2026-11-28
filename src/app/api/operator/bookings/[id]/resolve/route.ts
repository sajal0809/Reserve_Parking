import { z } from "zod";
import { body, handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { resolveIssue } from "@/lib/parking";

export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { resolution } = z.object({ resolution: z.string().default("") }).parse(await body(req));
  return await resolveIssue(await requireOperator(), id, resolution);
});
