import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { maxPhotoBytes } from "../student-photo";
import { HttpError } from "./errors";

/** Private bucket: photos are only served through /api/foto after an access check. */
const bucket = "foto-profilo";

async function ensureBucket() {
  const storage = createAdminClient().storage;
  const { error } = await storage.getBucket(bucket);
  if (!error) return;
  const created = await storage.createBucket(bucket, {
    public: false,
    fileSizeLimit: maxPhotoBytes,
    allowedMimeTypes: ["image/jpeg"],
  });
  if (created.error && !/exist/i.test(created.error.message))
    throw new HttpError(503, "Archivio foto non disponibile. Riprova.");
}

/** Only small JPEGs, as the profile page produces them. */
export async function checkPhoto(file: File) {
  if (
    file.type !== "image/jpeg" ||
    file.size < 100 ||
    file.size > maxPhotoBytes
  )
    throw new HttpError(400, "Carica un’immagine JPG di massimo 1 MB.");
  const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff)
    throw new HttpError(400, "Il file non è un’immagine JPG valida.");
}

export async function uploadPhoto(path: string, file: File) {
  await ensureBucket();
  const { error } = await createAdminClient()
    .storage.from(bucket)
    .upload(path, file, { contentType: "image/jpeg", upsert: false });
  if (error)
    throw new HttpError(503, "Caricamento della foto non riuscito. Riprova.");
}

export async function removePhoto(path: string) {
  await createAdminClient().storage.from(bucket).remove([path]);
}

export async function downloadPhoto(path: string) {
  const { data, error } = await createAdminClient()
    .storage.from(bucket)
    .download(path);
  if (error || !data) throw new HttpError(404, "Foto non disponibile.");
  return data;
}
