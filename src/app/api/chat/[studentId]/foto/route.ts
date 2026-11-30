import {
  checkOrigin,
  errorResponse,
  HttpError,
} from "@/modules/crm/server/auth";
import { requireChatAccess } from "@/modules/crm/server/chat-access";
import { postChatMessage } from "@/modules/crm/server/chat-store";
import {
  chatMessageSaved,
  checkChatPhoto,
  removeChatPhoto,
  uploadChatPhoto,
} from "@/modules/crm/server/chat-photo-storage";
import {
  chatAuthors,
  chatBody,
  chatPhotoMaxBytes,
  chatPhotoPath,
  chatPhotoSize,
  isChatClientId,
} from "@/modules/crm/chat";

type Context = { params: Promise<{ studentId: string }> };

/**
 * Sends a photo, with an optional caption. The browser has already resized
 * it to a small JPEG. Retrying with the same `clientId` overwrites the same
 * file and returns the message already saved: never a duplicate.
 */
export async function POST(request: Request, { params }: Context) {
  let stored: { path: string; studentId: string; clientId: string } | undefined;
  try {
    checkOrigin(request);
    const { studentId } = await params;
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > chatPhotoMaxBytes + 20_000)
      throw new HttpError(413, "La foto è troppo grande.");
    // Access first: nobody else gets to upload anything.
    const { user, access, kind, context, audience } =
      await requireChatAccess(studentId);
    if (context.student?.archived)
      throw new HttpError(409, "Lo studente è archiviato.");
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new HttpError(400, "Richiesta non valida.");
    }
    const file = form.get("file");
    const clientId = form.get("clientId");
    const size = chatPhotoSize(form.get("width"), form.get("height"));
    if (!(file instanceof File) || !isChatClientId(clientId) || !size)
      throw new HttpError(400, "Richiesta non valida.");
    const caption = chatBody(form.get("text") ?? "", { optional: true });
    if (!caption.ok) throw new HttpError(400, caption.error);
    const format = await checkChatPhoto(file);
    // Author and conversation come from the session, never from the form.
    const path = chatPhotoPath(studentId, user.id, clientId, format);
    await uploadChatPhoto(path, file);
    stored = { path, studentId, clientId };
    const message = await postChatMessage({
      studentId,
      author: { userId: user.id, kind, recordId: access.record_id },
      clientId,
      body: caption.body,
      recipients: audience(),
      photo: { path, ...size },
    });
    stored = undefined;
    return Response.json(
      { message, authors: chatAuthors(context, [message]) },
      {
        status: message.duplicate ? 200 : 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    // A stored file without its message is removed: right away when the
    // message was refused for sure, otherwise after checking it was not
    // saved (a timeout may hide a message that did go through).
    if (stored) {
      const refused =
        error instanceof HttpError &&
        [400, 404, 409, 429].includes(error.status);
      if (
        refused ||
        !(await chatMessageSaved(stored.studentId, stored.clientId))
      )
        await removeChatPhoto(stored.path).catch(() => undefined);
    }
    return errorResponse(error);
  }
}
