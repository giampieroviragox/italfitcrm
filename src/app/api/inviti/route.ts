import {
  requireAccess,
  checkOrigin,
  errorResponse,
  HttpError,
  readJsonInput,
} from "@/modules/crm/server/auth";
import { seesStudent, staffScope } from "@/modules/crm/permissions";
import { readCrm } from "@/modules/crm/server/repository";
import { prepareAccessLink } from "@/modules/crm/server/access-link";
import {
  emailConfiguration,
  emailStatus,
} from "@/modules/crm/server/email-config";
import { sendAccessEmail } from "@/modules/crm/server/access-email";
export async function GET() {
  try {
    await requireAccess(true);
    return Response.json(emailStatus(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const { user, access } = await requireAccess(true);
    const input = await readJsonInput(request);
    if (
      (input.kind !== "student" && input.kind !== "admin") ||
      typeof input.id !== "string" ||
      (input.delivery !== undefined &&
        input.delivery !== "link" &&
        input.delivery !== "email")
    )
      throw new HttpError(400, "Invito non valido.");
    if (input.delivery === "email" && !emailStatus().enabled)
      throw new HttpError(503, emailStatus().reason);
    if (input.kind === "admin" && access.role !== "owner")
      throw new HttpError(
        403,
        "Solo il proprietario può invitare amministratori.",
      );
    const current = await readCrm(user.id);
    const scope = staffScope(current.state, access.record_id);
    if (
      input.kind === "student" &&
      (!scope.can("students.edit") || !seesStudent(scope, input.id))
    )
      throw new HttpError(
        403,
        "Il tuo ruolo non può invitare questo studente.",
      );
    const person =
      input.kind === "student"
        ? current.state.students.find((s) => s.id === input.id && !s.archived)
        : current.state.admins.find(
            (a) => a.id === input.id && a.role !== "owner",
          );
    if (!person) throw new HttpError(404, "Scheda non trovata o archiviata.");
    if ("accessDisabled" in person && person.accessDisabled)
      throw new HttpError(
        409,
        "Riattiva l’accesso dalla scheda prima di generare un nuovo link.",
      );
    const { link } = await prepareAccessLink(user.id, input.kind, person);
    let emailSent = false,
      emailError = "";
    if (input.delivery === "email") {
      try {
        await sendAccessEmail(
          emailConfiguration(),
          person.email,
          "firstName" in person ? person.firstName : person.name,
          link,
          undefined,
          person.access ? "reinvite" : "invite",
        );
        emailSent = true;
      } catch {
        emailError =
          "Il servizio non ha confermato l’invio dell’email. Condividi il link personale qui sotto; evita di inviare nuovi inviti finché non hai verificato l’esito.";
      }
    }
    return Response.json(
      { link: link, email: person.email, emailSent, emailError },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
