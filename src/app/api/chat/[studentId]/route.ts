import {
  checkOrigin,
  errorResponse,
  HttpError,
  readJsonInput,
} from "@/modules/crm/server/auth";
import { requireChatAccess } from "@/modules/crm/server/chat-access";
import { postChatMessage, readChatPage } from "@/modules/crm/server/chat-store";
import {
  chatAuthors,
  chatBody,
  chatCursor,
  chatPageSize,
  isChatClientId,
  studentChatMessages,
} from "@/modules/crm/chat";

const noStore = { headers: { "Cache-Control": "no-store" } };
type Context = { params: Promise<{ studentId: string }> };

/**
 * One conversation. `?after=N`: messages after N, to catch up after a
 * doorbell. `?before=N`: older history. Neither: the latest page.
 */
export async function GET(request: Request, { params }: Context) {
  try {
    const { studentId } = await params;
    const search = new URL(request.url).searchParams;
    let after: number | undefined;
    let before: number | undefined;
    try {
      after = chatCursor(search.get("after"));
      before = chatCursor(search.get("before"));
    } catch {
      throw new HttpError(400, "Richiesta non valida.");
    }
    const { user, kind, context } = await requireChatAccess(studentId);
    const page = await readChatPage(studentId, user.id, {
      after,
      before,
      limit: after === undefined ? chatPageSize : 200,
    });
    const visible =
      kind === "student"
        ? studentChatMessages(context, page.messages)
        : {
            messages: page.messages,
            authors: chatAuthors(context, page.messages),
          };
    return Response.json({ ...page, ...visible }, noStore);
  } catch (error) {
    return errorResponse(error);
  }
}

/** Sends a message. Retrying with the same `clientId` never duplicates it. */
export async function POST(request: Request, { params }: Context) {
  try {
    checkOrigin(request);
    const { studentId } = await params;
    const input = await readJsonInput(request, 20_000);
    if (!isChatClientId(input.clientId))
      throw new HttpError(400, "Richiesta non valida.");
    const parsed = chatBody(input.text);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const { user, access, kind, context, audience } =
      await requireChatAccess(studentId);
    if (context.student?.archived)
      throw new HttpError(409, "Lo studente è archiviato.");
    const message = await postChatMessage({
      studentId,
      author: { userId: user.id, kind, recordId: access.record_id },
      clientId: input.clientId,
      body: parsed.body,
      recipients: audience(),
    });
    return Response.json(
      { message, authors: chatAuthors(context, [message]) },
      { status: message.duplicate ? 200 : 201, ...noStore },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
