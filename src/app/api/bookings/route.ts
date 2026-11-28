import { z } from "zod";
import { body, handler } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { createBooking, myBookings } from "@/lib/parking";

export const GET = handler(async () => ({ bookings: await myBookings(await requireUser()) }));

const Create = z.object({
  mallSlug: z.string().min(1),
  spotId: z.string().min(1),
  start: z.string().min(1),
  hours: z.number().int(),
  name: z.string(),
  phone: z.string(),
  vehicleNumber: z.string(),
});

export const POST = handler(async (req) => {
  const user = await requireUser();
  const input = Create.parse(await body(req));
  return { booking: await createBooking(user, input) };
});
