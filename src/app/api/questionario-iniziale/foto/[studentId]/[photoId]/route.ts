import {
  errorResponse,
  HttpError,
  requireAccess,
} from "@/modules/crm/server/auth";
import { readCrm } from "@/modules/crm/server/repository";
import { downloadIntakePhoto } from "@/modules/crm/server/intake-photo-storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { memberPermissions, staffScope } from "@/modules/crm/permissions";
import { chatPhotoContentType } from "@/modules/crm/chat";
import { intakePhoto } from "@/modules/crm/intake";
import type { AdminMember } from "@/modules/crm/model";

/**
 * Serves a questionnaire photo to the student and to the staff who can see
 * that student; never through a public URL. Photo ids are never reused.
 */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/questionario-iniziale/foto/[studentId]/[photoId]">,
) {
  try {
    const { studentId, photoId } = await ctx.params;
    const { access } = await requireAccess(false);
    if (access.role === "student" && access.record_id !== studentId)
      throw new HttpError(403, "Foto non disponibile.");
    const admin = createAdminClient();
    if (access.role !== "student") {
      const { data: member } = await admin
        .from("crm_admins")
        .select("payload")
        .eq("id", access.record_id)
        .maybeSingle();
      const permissions = memberPermissions(
        (member as { payload?: AdminMember } | null)?.payload,
      );
      if (!permissions.has("students.private"))
        throw new HttpError(403, "Foto non disponibile.");
      if (!permissions.has("students.all")) {
        const { state } = await readCrm(access.user_id);
        const scope = staffScope(state, access.record_id);
        if (scope.students && !scope.students.has(studentId))
          throw new HttpError(403, "Foto non disponibile.");
      }
    }
    const { data } = await admin
      .from("crm_students")
      .select("photos:payload->intake->photos")
      .eq("id", studentId)
      .maybeSingle();
    const photos = (data as { photos?: unknown } | null)?.photos;
    const photo = (Array.isArray(photos) ? photos : [])
      .map((p) => intakePhoto.safeParse(p))
      .find((p) => p.success && p.data.id === photoId)?.data;
    if (!photo || !photo.path.startsWith(`${studentId}/`))
      throw new HttpError(404, "Foto non disponibile.");
    const file = await downloadIntakePhoto(photo.path);
    return new Response(file, {
      headers: {
        "Content-Type": chatPhotoContentType(photo.path),
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
