import { cronAuthorized } from "@/lib/cron-auth";
import { reviewSubscriptions } from "@/modules/crm/server/guided-billing";

export const maxDuration = 300;
const headers = { "Cache-Control": "no-store" };

/** Every morning: subscriptions, paid blocks and renewals without a block. */
export async function GET(request: Request) {
  if (!cronAuthorized(request))
    return new Response(null, { status: 401, headers });
  try {
    const run = await reviewSubscriptions();
    console.info("Abbonamenti verificati", run);
    return Response.json(run, { headers });
  } catch (e) {
    console.error("Abbonamenti non verificati", (e as Error).message);
    return new Response(null, { status: 503, headers });
  }
}
