"use client";
import { chatPhotoMaxBytes, chatPhotoMaxSide } from "./chat";

export interface ChatPhotoDraft {
  blob: Blob;
  width: number;
  height: number;
  /** Local preview while sending; revoked when no longer shown. */
  url: string;
}

/**
 * Prepares a photo for the chat in the browser: the phone's orientation
 * applied, the longest side at most 1600 px, a JPEG under 2 MB. Metadata
 * such as the location of the shot does not survive the redraw.
 */
export async function prepareChatPhoto(file: File): Promise<ChatPhotoDraft> {
  if (!file.type.startsWith("image/")) throw new Error("Scegli un’immagine.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Formato non supportato: scegli una foto JPG o PNG.");
  }
  const scale = Math.min(
    1,
    chatPhotoMaxSide / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Impossibile preparare la foto.");
  // Transparent PNGs become white, not black, in a JPEG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  for (const quality of [0.85, 0.72, 0.6, 0.45]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (blob && blob.size <= chatPhotoMaxBytes)
      return { blob, width, height, url: URL.createObjectURL(blob) };
  }
  throw new Error("La foto è troppo grande. Scegline un’altra.");
}
