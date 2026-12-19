import { cronAuthorized } from "@/lib/cron-auth";
import { openWeek } from "@/modules/crm/server/lesson-opening-job";

const headers = { "Cache-Control": "no-store" };

/** Sunday, every hour: opens next week's lessons and schedules the emails. */
export async function GET(request: Request) {
  if (!cronAuthorized(request))
    return new Response(null, { status: 401, headers });
  try {
    const run = await openWeek();
    console.info("Iscrizioni della settimana", run);
    return Response.json(run, { headers });
  } catch (e) {
    console.error("Iscrizioni non aperte", (e as Error).message);
    return new Response(null, { status: 503, headers });
  }
}
