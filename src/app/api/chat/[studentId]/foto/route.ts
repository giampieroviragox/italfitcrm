import {
  checkOrigin,
  errorResponse,
  HttpError,
} from "@/modules/crm/server/auth";
import { requireChatAccess } from "@/modules/crm/server/chat-access";
import { postChatMessage } from "@/modules/crm/server/chat-store";
import {
  checkChatPhoto,
  removeChatPhotos,
  savedChatPhotoPaths,
  uploadChatPhoto,
} from "@/modules/crm/server/chat-photo-storage";
import {
  chatAuthors,
  chatBody,
  chatPhotoBatchMaxBytes,
  chatPhotoBatchSizeError,
  chatPhotoCountError,
  chatPhotoMaxCount,
  chatPhotoPath,
  chatPhotoSize,
  isChatClientId,
} from "@/modules/crm/chat";

type Context = { params: Promise<{ studentId: string }> };

/**
 * Stores all photos before publishing a single message with one optional
 * caption. Each attempt owns its files, while clientId identifies the message.
 */
export async function POST(request: Request, { params }: Context) {
  let uploaded: string[] = [];
  let posting: { studentId: string; clientId: string } | undefined;
  try {
    checkOrigin(request);
    const { studentId } = await params;
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > chatPhotoBatchMaxBytes + 20_000)
      throw new HttpError(413, chatPhotoBatchSizeError);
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
    const files = form.getAll("file");
    const widths = form.getAll("width");
    const heights = form.getAll("height");
    const clientId = form.get("clientId");
    if (files.length > chatPhotoMaxCount)
      throw new HttpError(400, chatPhotoCountError);
    if (
      !isChatClientId(clientId) ||
      !files.length ||
      files.length !== widths.length ||
      files.length !== heights.length ||
      !files.every((file) => file instanceof File)
    )
      throw new HttpError(400, "Richiesta non valida.");
    if (
      files.reduce((bytes, file) => bytes + file.size, 0) >
      chatPhotoBatchMaxBytes
    )
      throw new HttpError(413, chatPhotoBatchSizeError);
    const caption = chatBody(form.get("text") ?? "", { optional: true });
    if (!caption.ok) throw new HttpError(400, caption.error);
    const attempt = crypto.randomUUID();
    const photos = await Promise.all(
      files.map(async (file, index) => {
        const size = chatPhotoSize(widths[index], heights[index]);
        if (!size)
          throw new HttpError(400, "Dimensioni della foto non valide.");
        const format = await checkChatPhoto(file);
        const path = chatPhotoPath(studentId, user.id, clientId, format, {
          attempt,
          index,
        });
        return { path, ...size };
      }),
    );
    uploaded = photos.map((photo) => photo.path);
    const uploads = await Promise.allSettled(
      photos.map((photo, index) => uploadChatPhoto(photo.path, files[index]!)),
    );
    const failed = uploads.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
    posting = { studentId, clientId };
    const message = await postChatMessage({
      studentId,
      author: { userId: user.id, kind, recordId: access.record_id },
      clientId,
      body: caption.body,
      recipients: audience(),
      photos,
    });
    if (message.duplicate)
      await removeChatPhotos(uploaded).catch(() => undefined);
    return Response.json(
      { message, authors: chatAuthors(context, [message]) },
      {
        status: message.duplicate ? 200 : 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    if (uploaded.length) {
      const refused =
        error instanceof HttpError &&
        [400, 404, 409, 429].includes(error.status);
      // A timeout can hide a commit. Keep the files if we cannot yet tell
      // which attempt, if any, was published.
      const saved =
        posting && !refused
          ? await savedChatPhotoPaths(
              posting.studentId,
              posting.clientId,
            ).catch(() => null)
          : new Set<string>();
      if (saved)
        await removeChatPhotos(
          uploaded.filter((path) => !saved.has(path)),
        ).catch(() => undefined);
    }
    return errorResponse(error);
  }
}
