import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || !authorization) {
    return new Response(null, { status: 401, headers });
  }

  const supplied = Buffer.from(authorization);
  const expected = Buffer.from(`Bearer ${secret}`);
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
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
