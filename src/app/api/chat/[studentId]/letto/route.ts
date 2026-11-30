import {
  checkOrigin,
  errorResponse,
  HttpError,
  readJsonInput,
} from "@/modules/crm/server/auth";
import { requireChatAccess } from "@/modules/crm/server/chat-access";
import { markChatRead } from "@/modules/crm/server/chat-store";

type Context = { params: Promise<{ studentId: string }> };

/** Marks the conversation read up to `seq`; never moves backwards. */
export async function POST(request: Request, { params }: Context) {
  try {
    checkOrigin(request);
    const { studentId } = await params;
    const input = await readJsonInput(request, 200);
    if (!Number.isSafeInteger(input.seq) || (input.seq as number) < 0)
      throw new HttpError(400, "Richiesta non valida.");
    const { user, kind, audience } = await requireChatAccess(studentId);
    const readSeq = await markChatRead({
      studentId,
      userId: user.id,
      kind,
      seq: input.seq as number,
      recipients: audience(),
    });
    return Response.json(
      { readSeq },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
