import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { chatPhotoMaxBytes } from "../chat";
import { HttpError } from "./errors";

/**
 * Private bucket for chat photos: never public, served only by
 * /api/chat/[studentId]/foto/[messageId] after the conversation's own check.
 */
const bucket = "chat-foto";

async function ensureBucket() {
  const storage = createAdminClient().storage;
  const { error } = await storage.getBucket(bucket);
  if (!error) return;
  const created = await storage.createBucket(bucket, {
    public: false,
    fileSizeLimit: chatPhotoMaxBytes,
    allowedMimeTypes: ["image/jpeg"],
  });
  if (created.error && !/exist/i.test(created.error.message))
    throw new HttpError(503, "Archivio foto non disponibile. Riprova.");
}

/** Only JPEGs as the chat produces them, checked by their first bytes. */
export async function checkChatPhoto(file: File) {
  if (
    file.type !== "image/jpeg" ||
    file.size < 100 ||
    file.size > chatPhotoMaxBytes
  )
    throw new HttpError(400, "Invia un’immagine JPG di massimo 2 MB.");
  const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff)
    throw new HttpError(400, "Il file non è un’immagine JPG valida.");
}

/**
 * Stores the photo; a retry of the same message overwrites its own file,
 * so a send repeated after a timeout never leaves a second copy.
 */
export async function uploadChatPhoto(path: string, file: File) {
  await ensureBucket();
  const { error } = await createAdminClient()
    .storage.from(bucket)
    .upload(path, file, { contentType: "image/jpeg", upsert: true });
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
