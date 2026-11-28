import { handler } from "@/lib/http";
import { availability, getMall } from "@/lib/parking";
import { getUser } from "@/lib/auth";

export const GET = handler(async (req, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const url = new URL(req.url);
  const mall = await getMall(slug);
  const spots = await availability(mall, url.searchParams.get("start") ?? "", Number(url.searchParams.get("hours") ?? 1), await getUser());
  return { spots, checkedAt: new Date().toISOString() };
});
