import { createAdminClient } from "@/lib/supabase/admin";
import { cronAuthorized } from "@/lib/cron-auth";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  if (!cronAuthorized(request)) {
    return new Response(null, { status: 401, headers });
  }

  const { error } = await createAdminClient()
    .from("crm_meta")
    .select("id")
    .eq("id", 1)
    .single();

  if (error) {
    console.error("Controllo Supabase fallito", error.code);
    return new Response(null, { status: 503, headers });
  }

  return new Response(null, { status: 204, headers });
}
