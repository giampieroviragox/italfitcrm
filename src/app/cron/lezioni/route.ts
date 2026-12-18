import { cronAuthorized } from "@/lib/cron-auth";
import { countLessons } from "@/modules/crm/server/lesson-count";

const headers = { "Cache-Control": "no-store" };

/** Every evening: counts the day's lessons, from the pack or as to be paid. */
export async function GET(request: Request) {
  if (!cronAuthorized(request))
    return new Response(null, { status: 401, headers });
  try {
    const run = await countLessons();
    console.info("Lezioni contate", run);
    return Response.json(run, { headers });
  } catch (e) {
    console.error("Lezioni non contate", (e as Error).message);
    return new Response(null, { status: 503, headers });
  }
}
