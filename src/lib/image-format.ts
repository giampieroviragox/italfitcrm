/**
 * HEIC/HEIF photos (the iPhone default) start with an ISO-BMFF "ftyp" box
 * whose brand names the format. Checked on the bytes, since browsers often
 * report an empty or generic type for them.
 */
const heicBrands = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);

export function isHeicHeader(bytes: Uint8Array) {
  if (bytes.length < 12) return false;
  const text = (from: number, to: number) =>
    String.fromCharCode(...bytes.subarray(from, to));
  return text(4, 8) === "ftyp" && heicBrands.has(text(8, 12));
}

export function looksHeicByName(file: { name: string; type: string }) {
  return (
    /^image\/hei[cf](-sequence)?$/.test(file.type) ||
    /\.(heic|heif)$/i.test(file.name)
  );
}

/** What file pickers accept for photos: every image, HEIC included. */
export const photoAccept = "image/*,.heic,.heif";
