import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  chatPhotoContentType,
  chatPhotoFormat,
  chatPhotoMaxBytes,
  chatPhotoTypes,
  type ChatPhotoFormat,
} from "../chat";
import { HttpError } from "./errors";

/**
 * Private bucket for chat photos: never public, served only by
 * /api/chat/[studentId]/foto/[messageId] after the conversation's own check.
 */
const bucket = "chat-foto";

const settings = {
  public: false,
  fileSizeLimit: chatPhotoMaxBytes,
  allowedMimeTypes: Object.values(chatPhotoTypes),
};
let ready: Promise<void> | undefined;

/** Creates the bucket, or brings an older one (JPEG only) up to date. */
function ensureBucket() {
  ready ??= (async () => {
    const storage = createAdminClient().storage;
    const { data, error } = await storage.getBucket(bucket);
    if (!error) {
      const allowed = data.allowed_mime_types ?? [];
      if (settings.allowedMimeTypes.every((t) => allowed.includes(t))) return;
      const updated = await storage.updateBucket(bucket, settings);
      if (updated.error) throw new Error(updated.error.message);
      return;
    }
    const created = await storage.createBucket(bucket, settings);
    if (created.error && !/exist/i.test(created.error.message))
      throw new Error(created.error.message);
  })().catch(() => {
    ready = undefined;
    throw new HttpError(503, "Archivio foto non disponibile. Riprova.");
  });
  return ready;
}

/**
 * Only images as the chat produces them (WebP or JPEG), recognised by
 * their first bytes rather than by what the browser declares.
 */
export async function checkChatPhoto(file: File): Promise<ChatPhotoFormat> {
  if (file.size < 100 || file.size > chatPhotoMaxBytes)
    throw new HttpError(400, "Invia una foto di massimo 2 MB.");
  const format = chatPhotoFormat(
    new Uint8Array(await file.slice(0, 12).arrayBuffer()),
  );
  if (!format || file.type !== chatPhotoTypes[format])
    throw new HttpError(400, "Il file non è una foto valida.");
  return format;
}

/**
 * Stores a photo at the unique path of this upload attempt.
 */
export async function uploadChatPhoto(path: string, file: File) {
  await ensureBucket();
  const { error } = await createAdminClient()
    .storage.from(bucket)
    .upload(path, file, {
      contentType: chatPhotoContentType(path),
      upsert: false,
    });
  if (error)
    throw new HttpError(503, "Invio della foto non riuscito. Riprova.");
}

export async function removeChatPhotos(paths: string[]) {
  if (paths.length)
    await createAdminClient().storage.from(bucket).remove(paths);
}

export async function downloadChatPhoto(path: string) {
  const { data, error } = await createAdminClient()
    .storage.from(bucket)
    .download(path);
  if (error || !data) throw new HttpError(404, "Foto non disponibile.");
  return data;
}

function galleryPath(gallery: unknown, index: number) {
  if (!Array.isArray(gallery)) return undefined;
  const path = (gallery[index] as { path?: unknown } | undefined)?.path;
  return typeof path === "string" ? path : undefined;
}

/** After an uncertain write, only discard files that a confirmed message does not use. */
export async function savedChatPhotoPaths(studentId: string, clientId: string) {
  const { data, error } = await createAdminClient()
    .from("crm_chat_messages")
    .select("photo_path,photo_gallery")
    .eq("student_id", studentId)
    .eq("client_id", clientId)
    .maybeSingle();
  if (error || !data) return null;
  return new Set([
    data.photo_path,
    ...(Array.isArray(data.photo_gallery)
      ? data.photo_gallery.map((_, index) =>
          galleryPath(data.photo_gallery, index),
        )
      : []),
  ]);
}

/** Path of a message's photo, only within the given conversation. */
export async function chatPhotoOf(
  studentId: string,
  messageId: string,
  index: number,
) {
  const { data, error } = await createAdminClient()
    .from("crm_chat_messages")
    .select(index === 0 ? "photo_path" : "photo_gallery")
    .eq("id", messageId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (error) throw new HttpError(503, "Foto non disponibile. Riprova.");
  const path =
    data &&
    (index === 0
      ? "photo_path" in data && data.photo_path
      : "photo_gallery" in data && galleryPath(data.photo_gallery, index));
  if (!path) throw new HttpError(404, "Foto non disponibile.");
  return path;
}
