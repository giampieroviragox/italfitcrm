"use client";
import { chatPhotoMaxBytes, chatPhotoMaxSide } from "./chat";
import { decodeImage } from "@/lib/decode-image";
import { encodeCanvas } from "@/lib/encode-image";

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
  // HEIC files may come with an empty type: the decoder checks the bytes.
  if (file.type && !file.type.startsWith("image/"))
    throw new Error("Scegli un’immagine.");
  const bitmap = await decodeImage(file);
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
  // WebP where the browser can write it, JPEG otherwise; 80% looks the same
  // as the original on a phone screen.
  const blob = await encodeCanvas(canvas, {
    quality: 0.8,
    maxBytes: chatPhotoMaxBytes,
  });
  return { blob, width, height, url: URL.createObjectURL(blob) };
}
