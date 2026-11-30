import type { StudentPhoto } from "../../types/domain.ts";

/** Photos are resized in the browser to a small square JPEG before upload. */
export const photoSize = 512;
export const maxPhotoBytes = 1024 * 1024;

/** Storage path of a student's photo: their folder, one file per upload. */
export const photoPath = (studentId: string, id: string) =>
  `${studentId}/${id}.jpg`;

export function isStudentPhoto(value: unknown, studentId: unknown) {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return (
    Object.keys(p).every((k) => k === "path" || k === "updatedAt") &&
    typeof p.path === "string" &&
    typeof studentId === "string" &&
    p.path.startsWith(`${studentId}/`) &&
    /^[\w-]+\/[\w-]+\.jpg$/.test(p.path) &&
    typeof p.updatedAt === "string" &&
    !Number.isNaN(Date.parse(p.updatedAt))
  );
}

/** URL of a student's photo; changes with every upload, so it can be cached. */
export function photoSrc(student: { id: string; photo?: StudentPhoto }) {
  if (!student.photo) return undefined;
  const version = student.photo.path.split("/")[1]?.replace(/\.jpg$/, "");
  return `/api/foto/${encodeURIComponent(student.id)}?v=${encodeURIComponent(version ?? "")}`;
}
