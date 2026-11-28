import { handler } from "@/lib/http";
import { getUser } from "@/lib/auth";
import { getProfile } from "@/lib/parking";
import { devAuthEnabled, paymentsMode, supabaseConfigured } from "@/lib/config";

export const GET = handler(async () => {
  const user = await getUser();
  return {
    user,
    profile: user ? await getProfile(user.id) : null,
    auth: { supabase: supabaseConfigured(), dev: devAuthEnabled() },
    payments: paymentsMode(),
  };
});
