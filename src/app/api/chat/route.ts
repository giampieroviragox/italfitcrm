import { errorResponse, requireAccess } from "@/modules/crm/server/auth";
import { readChatInbox } from "@/modules/crm/server/chat-store";
import { readCrm } from "@/modules/crm/server/repository";
import { seesStudent, staffScope } from "@/modules/crm/permissions";

/**
 * Conversations of the signed-in account with what is unread. A student
 * gets their own; a team member those of the students they see in the CRM.
 */
export async function GET() {
  try {
    const { user, access } = await requireAccess(false);
    let studentIds: string[];
    if (access.role === "student") studentIds = [access.record_id];
    else {
      const { state } = await readCrm(user.id);
      const scope = staffScope(state, access.record_id);
      studentIds = state.students
        .filter((s) => !s.archived && seesStudent(scope, s.id))
        .map((s) => s.id);
    }
    const conversations = await readChatInbox(user.id, studentIds);
    return Response.json(
      {
        conversations,
        unread: conversations.reduce((sum, c) => sum + c.unread, 0),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
