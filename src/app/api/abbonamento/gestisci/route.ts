import {
  checkOrigin,
  errorResponse,
  HttpError,
  readJsonInput,
  requireAccess,
} from "@/modules/crm/server/auth";
import { latestSubscription } from "@/modules/crm/guided-subscriptions";
import { readStudentScopeForUser } from "@/modules/crm/server/repository";
import { syncSubscription } from "@/modules/crm/server/guided-billing";
import { managePage, type ManageAction } from "@/modules/crm/server/stripe";

const actions: ManageAction[] = ["manage", "card", "cancel", "pay"];

/**
 * Sends a student to the Stripe page of their own subscription, or reads it
 * again from Stripe when they come back.
 */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const { access, preloaded } = await requireAccess(
      false,
      readStudentScopeForUser,
    );
    if (access.role !== "student" || !preloaded)
      throw new HttpError(403, "Questa operazione è riservata agli studenti.");
    const input = await readJsonInput(request, 1000);
    const action = actions.find((a) => a === input.action);
    const student = preloaded.state.students.find(
      (s) => s.id === access.record_id,
    );
    const subscription = student && latestSubscription(student);
    if (!subscription || (!action && input.action !== "refresh"))
      throw new HttpError(400, "Abbonamento non trovato.");
    const noStore = { headers: { "Cache-Control": "no-store" } };
    // Back from Stripe: the page must not show the state of before.
    if (!action) {
      await syncSubscription(subscription.id);
      return Response.json({ ok: true }, noStore);
    }
    let url;
    try {
      url = await managePage(subscription, action);
    } catch (e) {
      console.error("Pagina Stripe non aperta", (e as Error).message);
      throw new HttpError(503, "Stripe non risponde. Riprova tra poco.");
    }
    return Response.json({ url }, noStore);
  } catch (e) {
    return errorResponse(e);
  }
}
