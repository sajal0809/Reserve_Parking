import { handler } from "@/lib/http";
import { requireOperator } from "@/lib/auth";
import { lookupPass } from "@/lib/parking";

export const GET = handler(async (req) => {
  await requireOperator();
  const url = new URL(req.url);
  return await lookupPass(url.searchParams.get("q") ?? "", url.searchParams.get("mall") ?? undefined);
});
