"use client";
import { isHeicHeader, looksHeicByName } from "./image-format";

export async function isHeic(file: Blob & { name?: string; type: string }) {
  if (looksHeicByName({ name: file.name ?? "", type: file.type })) return true;
  return isHeicHeader(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
}

/**
 * Reads a photo into a bitmap with the phone's orientation applied. Browsers
 * that cannot decode HEIC themselves (Chrome and Firefox outside Apple
 * devices) get it converted by libheif, loaded only for those files.
 */
export async function decodeImage(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    if (!(await isHeic(file)))
      throw new Error(
        "Formato non supportato: scegli una foto JPG, PNG o HEIC.",
      );
  }
  try {
    const { heicTo } = await import("heic-to/next");
    return await heicTo({ blob: file, type: "bitmap" });
  } catch {
    throw new Error(
      "Impossibile leggere questa foto HEIC. Scegline un’altra o salvala come JPG.",
    );
  }
}
