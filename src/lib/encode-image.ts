"use client";

let webp: Promise<boolean> | undefined;
/**
 * Whether this browser writes WebP from a canvas. Chrome, Edge, Firefox and
 * Android do; Safari (iPhone included) silently writes PNG instead, so it
 * gets JPEG. Every current browser can show WebP.
 */
export function canEncodeWebp() {
  webp ??= new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    canvas.toBlob((b) => resolve(b?.type === "image/webp"), "image/webp", 0.8);
  });
  return webp;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * The canvas as the smallest good-looking file: WebP where possible (about
 * a third smaller than JPEG for the same look), JPEG otherwise. Starts at
 * `quality` and lowers it only if the file would exceed `maxBytes`.
 */
export async function encodeCanvas(
  canvas: HTMLCanvasElement,
  { quality, maxBytes }: { quality: number; maxBytes: number },
): Promise<Blob> {
  const type = (await canEncodeWebp()) ? "image/webp" : "image/jpeg";
  for (const q of [quality, quality - 0.1, quality - 0.2, quality - 0.35]) {
    if (q < 0.3) break;
    const blob = await toBlob(canvas, type, q);
    if (blob && blob.type === type && blob.size <= maxBytes) return blob;
  }
  throw new Error("La foto è troppo grande. Scegline un’altra.");
}

/** File extension for an encoded image. */
export const imageExtension = (type: string) =>
  type === "image/webp" ? "webp" : "jpg";
