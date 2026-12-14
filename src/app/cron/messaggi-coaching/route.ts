import { cronAuthorized } from "@/lib/cron-auth";
import { sendCoachingNotices } from "@/modules/crm/server/coaching-notices";

const headers = { "Cache-Control": "no-store" };

/** Daily: renewal and end-of-package messages in the coaching chats. */
export async function GET(request: Request) {
  if (!cronAuthorized(request))
    return new Response(null, { status: 401, headers });
  try {
    const run = await sendCoachingNotices();
    console.info("Messaggi coaching", {
      sent: run.sent,
      already: run.already,
      skipped: run.skipped.length,
    });
    return Response.json(run, { headers });
  } catch (e) {
    console.error("Messaggi coaching non inviati", (e as Error).message);
    return new Response(null, { status: 503, headers });
  }
}
