import { handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { operatorBoard } from "@/lib/parking";

export const GET = handler(async (_req, ctx: { params: Promise<{ slug: string }> }) => {
  await requireOperator();
  const { slug } = await ctx.params;
  return { board: await operatorBoard(slug) };
});
