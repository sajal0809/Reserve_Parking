import { handler } from "@/lib/http";
import { listMalls } from "@/lib/parking";

export const GET = handler(async () => ({ malls: await listMalls() }));
