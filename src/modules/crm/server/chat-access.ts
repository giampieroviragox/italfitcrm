import "server-only";
import { chatAudience, staffSeesChat, type ChatAuthorKind } from "../chat";
import { HttpError, requireAccess } from "./auth";
import { readChatContext } from "./chat-store";

/**
 * Who is opening a conversation, decided on the server from the session:
 * a student only their own, a team member only students they see in the CRM.
 * The context is read in parallel with the session checks.
 */
export async function requireChatAccess(studentId: string) {
  if (!studentId || studentId.length > 200)
    throw new HttpError(404, "Conversazione non trovata.");
  const {
    user,
    access,
    preloaded: context,
  } = await requireAccess(false, () => readChatContext(studentId));
  if (!context.student) throw new HttpError(404, "Conversazione non trovata.");
  let kind: ChatAuthorKind;
  if (access.role === "student") {
    // Never reveal whether another student's conversation exists.
    if (access.record_id !== studentId)
      throw new HttpError(404, "Conversazione non trovata.");
    kind = "student";
  } else {
    if (!staffSeesChat(context, access.record_id))
      throw new HttpError(403, "Non segui questo studente.");
    kind = "staff";
  }
  return {
    user,
    access,
    kind,
    context,
    /** Accounts to ring, the author's other devices included. */
    audience: () => chatAudience(context),
  };
}
