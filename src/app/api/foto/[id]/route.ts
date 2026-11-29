import {
  errorResponse,
  HttpError,
  requireAccess,
} from "@/modules/crm/server/auth";
import { readCrm } from "@/modules/crm/server/repository";
import { downloadPhoto } from "@/modules/crm/server/photo-storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { memberPermissions, staffScope } from "@/modules/crm/permissions";
import type { AdminMember } from "@/modules/crm/model";
import { isStudentPhoto } from "@/modules/crm/student-photo";

/**
 * Serves a student's photo to the student and to the staff who can see that
 * student; never through a public URL. The URL changes with every upload.
 */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/foto/[id]">,
) {
  try {
    const { id } = await ctx.params;
    const { access } = await requireAccess(false);
    if (access.role === "student" && access.record_id !== id)
      throw new HttpError(403, "Foto non disponibile.");
    const admin = createAdminClient();
    if (access.role !== "student") {
      // Staff who see every student need no further check; coaches only
      // see their own students, which needs the whole team state.
      const { data: member } = await admin
        .from("crm_admins")
        .select("payload")
        .eq("id", access.record_id)
        .maybeSingle();
      const permissions = memberPermissions(
        (member as { payload?: AdminMember } | null)?.payload,
      );
      if (!permissions.has("students.all")) {
        const { state } = await readCrm(access.user_id);
        const scope = staffScope(state, access.record_id);
        if (scope.students && !scope.students.has(id))
          throw new HttpError(403, "Foto non disponibile.");
      }
    }
    const { data } = await admin
      .from("crm_students")
      .select("photo:payload->photo")
      .eq("id", id)
      .maybeSingle();
    const photo = (data as { photo?: unknown } | null)?.photo;
    if (!isStudentPhoto(photo, id))
      throw new HttpError(404, "Foto non disponibile.");
    const file = await downloadPhoto((photo as { path: string }).path);
    return new Response(file, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
