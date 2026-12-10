import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  chatPhotoContentType,
  chatPhotoMaxBytes,
  chatPhotoTypes,
} from "../chat";
import { HttpError } from "./errors";

/**
 * Private bucket for the optional photos of the initial questionnaire: never
 * public, served only by /api/questionario-iniziale/foto/[studentId]/[photoId]
 * to the student and to the staff who can see them. Same formats as the chat.
 */
const bucket = "questionario-foto";
const settings = {
  public: false,
  fileSizeLimit: chatPhotoMaxBytes,
  allowedMimeTypes: Object.values(chatPhotoTypes),
};
let ready: Promise<void> | undefined;
function ensureBucket() {
  ready ??= (async () => {
    const storage = createAdminClient().storage;
    const { error } = await storage.getBucket(bucket);
    if (!error) return;
    const created = await storage.createBucket(bucket, settings);
    if (created.error && !/exist/i.test(created.error.message))
      throw new Error(created.error.message);
  })().catch(() => {
    ready = undefined;
    throw new HttpError(503, "Archivio foto non disponibile. Riprova.");
  });
  return ready;
}

export async function uploadIntakePhoto(path: string, file: File) {
  await ensureBucket();
  const { error } = await createAdminClient()
    .storage.from(bucket)
    .upload(path, file, {
      contentType: chatPhotoContentType(path),
      upsert: false,
    });
  if (error)
    throw new HttpError(503, "Caricamento della foto non riuscito. Riprova.");
}

export async function removeIntakePhotos(paths: string[]) {
  if (paths.length)
    await createAdminClient().storage.from(bucket).remove(paths);
}

export async function downloadIntakePhoto(path: string) {
  const { data, error } = await createAdminClient()
    .storage.from(bucket)
    .download(path);
  if (error || !data) throw new HttpError(404, "Foto non disponibile.");
  return data;
}
