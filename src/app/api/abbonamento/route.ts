import { z } from "zod";
import {
  checkOrigin,
  errorResponse,
  HttpError,
  readJsonInput,
  requireAccess,
} from "@/modules/crm/server/auth";
import { startSubscription } from "@/modules/crm/server/guided-billing";
import { isGuidedCategory } from "@/modules/crm/plan-cycles";

const form = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.email().max(200).toLowerCase(),
});

/** Opens the Stripe payment page of a guided program. Public. */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const input = await readJsonInput(request, 2000);
    if (!isGuidedCategory(input.category))
      throw new HttpError(400, "Programma non valido.");
    if (input.accepted !== true)
      throw new HttpError(400, "Conferma le condizioni dell’abbonamento.");
    let student: string | undefined;
    let staff = false;
    try {
      const { access } = await requireAccess();
      if (access.role === "student") student = access.record_id;
      else staff = true;
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 401)) throw e;
    }
    const buyer = form.safeParse(input);
    if (!student && !buyer.success)
      throw new HttpError(400, "Controlla nome, cognome ed email.");
    const url = await startSubscription(
      input.category,
      buyer.data ?? { firstName: "", lastName: "", email: "" },
      { staff, studentId: student },
    );
    return Response.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
