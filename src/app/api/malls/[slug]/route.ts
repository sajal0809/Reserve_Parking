import { handler } from "@/lib/http";
import { getMall, getSpots } from "@/lib/parking";
import { RULES } from "@/lib/config";

export const GET = handler(async (_req, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const mall = await getMall(slug);
  return { mall, spots: await getSpots(mall.id), rules: RULES };
});
