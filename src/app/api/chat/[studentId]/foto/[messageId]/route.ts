import { errorResponse, HttpError } from "@/modules/crm/server/auth";
import { requireChatAccess } from "@/modules/crm/server/chat-access";
import {
  chatPhotoOf,
  downloadChatPhoto,
} from "@/modules/crm/server/chat-photo-storage";

type Context = { params: Promise<{ studentId: string; messageId: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The photo of one message, to whoever may read the conversation: the
 * student and the team that follows them. Never through a public URL.
 */
export async function GET(_request: Request, { params }: Context) {
  try {
    const { studentId, messageId } = await params;
    if (!uuid.test(messageId))
      throw new HttpError(404, "Foto non disponibile.");
    await requireChatAccess(studentId);
    const file = await downloadChatPhoto(
      await chatPhotoOf(studentId, messageId),
    );
    return new Response(file, {
      headers: {
        "Content-Type": "image/jpeg",
        // A message's photo never changes; only this browser may keep it.
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
