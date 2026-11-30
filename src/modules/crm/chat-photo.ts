"use client";
import {
  chatPhotoBatchMaxBytes,
  chatPhotoMaxBytes,
  chatPhotoMaxSide,
} from "./chat";
import { decodeImage } from "@/lib/decode-image";
import { encodeCanvas } from "@/lib/encode-image";
import { looksHeicByName } from "@/lib/image-format";

export interface ChatPhotoDraft {
  blob: Blob;
  width: number;
  height: number;
  /** Local preview while sending; revoked when no longer shown. */
  url: string;
}

/**
 * Prepares a photo for the chat in the browser: the phone's orientation
 * applied, the longest side at most 1600 px, WebP (or JPEG) under 2 MB. Metadata
 * such as the location of the shot does not survive the redraw.
 */
export async function prepareChatPhoto(file: File): Promise<ChatPhotoDraft> {
  if (file.type && !file.type.startsWith("image/") && !looksHeicByName(file))
    throw new Error("Scegli un’immagine.");
  const photo = await encodeChatPhoto(file, chatPhotoMaxBytes);
  return { ...photo, url: URL.createObjectURL(photo.blob) };
}

async function encodeChatPhoto(file: File, maxBytes: number) {
  const bitmap = await decodeImage(file);
  const canvas = document.createElement("canvas");
  const longSide = Math.max(bitmap.width, bitmap.height);
  try {
    for (const side of new Set(
      [chatPhotoMaxSide, 1100, 720].map((size) => Math.min(size, longSide)),
    )) {
      const scale = side / longSide;
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Impossibile preparare la foto.");
      // Transparent PNGs become white, not black, in a JPEG.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
      try {
        const blob = await encodeCanvas(canvas, { quality: 0.8, maxBytes });
        return { blob, width, height };
      } catch {
        // Retry at a smaller size only when the encoded file exceeds its budget.
      }
    }
    throw new Error("La foto è troppo grande. Scegline un’altra.");
  } finally {
    bitmap.close();
  }
}

/** Keep normal quality unless the photos together need to fit a smaller upload. */
export async function fitChatPhotoBatch(photos: ChatPhotoDraft[]) {
  if (
    photos.reduce((bytes, photo) => bytes + photo.blob.size, 0) <=
    chatPhotoBatchMaxBytes
  )
    return photos;
  const maxBytes = Math.floor(chatPhotoBatchMaxBytes / photos.length);
  const batch: ChatPhotoDraft[] = [];
  for (const photo of photos) {
    const resized =
      photo.blob.size > maxBytes
        ? await encodeChatPhoto(
            new File([photo.blob], "foto", { type: photo.blob.type }),
            maxBytes,
          )
        : photo;
    batch.push({ ...resized, url: photo.url });
  }
  return batch;
}
