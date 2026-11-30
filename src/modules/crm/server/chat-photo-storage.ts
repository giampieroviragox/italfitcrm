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
 * Stores the photo; a retry of the same message overwrites its own file,
 * so a send repeated after a timeout never leaves a second copy.
 */
export async function uploadChatPhoto(path: string, file: File) {
  await ensureBucket();
  const { error } = await createAdminClient()
    .storage.from(bucket)
    .upload(path, file, {
      contentType: chatPhotoContentType(path),
      upsert: true,
    });
  if (error)
    throw new HttpError(503, "Invio della foto non riuscito. Riprova.");
}

export async function removeChatPhoto(path: string) {
  await createAdminClient().storage.from(bucket).remove([path]);
}

export async function downloadChatPhoto(path: string) {
  const { data, error } = await createAdminClient()
    .storage.from(bucket)
    .download(path);
  if (error || !data) throw new HttpError(404, "Foto non disponibile.");
  return data;
}

/** Whether a message with this client ID was saved in the conversation. */
export async function chatMessageSaved(studentId: string, clientId: string) {
  const { data, error } = await createAdminClient()
    .from("crm_chat_messages")
    .select("id")
    .eq("student_id", studentId)
    .eq("client_id", clientId)
    .maybeSingle();
  // When unsure, keep the file: a photo without message is better than a
  // message without photo.
  return error ? true : Boolean(data);
}

/** Path of a message's photo, only within the given conversation. */
export async function chatPhotoOf(studentId: string, messageId: string) {
  const { data, error } = await createAdminClient()
    .from("crm_chat_messages")
    .select("photo_path")
    .eq("id", messageId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (error) throw new HttpError(503, "Foto non disponibile. Riprova.");
  const path = (data as { photo_path?: string | null } | null)?.photo_path;
  if (!path) throw new HttpError(404, "Foto non disponibile.");
  return path;
}
