import { z } from "zod";
import { body, handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { addRow, getMall } from "@/lib/parking";

export const POST = handler(async (req, ctx: { params: Promise<{ slug: string }> }) => {
  const op = await requireOperator();
  const { slug } = await ctx.params;
  const mall = await getMall(slug);
  const row = z
    .object({ label: z.string(), name: z.string().default(""), count: z.number().int(), vehicleType: z.enum(["car", "bike"]) })
    .parse(await body(req));
  return { spots: await addRow(op, mall.id, row) };
});
