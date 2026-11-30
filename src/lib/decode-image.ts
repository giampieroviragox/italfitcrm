"use client";
import { isHeicHeader, looksHeicByName } from "./image-format";

async function isHeic(file: Blob & { name?: string; type: string }) {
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

/** HEIC files, which most browsers cannot show, become JPEGs. */
export async function heicToJpeg(file: File, quality = 0.85): Promise<File> {
  if (!(await isHeic(file))) return file;
  const bitmap = await decodeImage(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
  if (!blob) throw new Error("Impossibile convertire la foto HEIC.");
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", {
    type: "image/jpeg",
  });
}
