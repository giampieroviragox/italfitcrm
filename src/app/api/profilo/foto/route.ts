import {
  checkOrigin,
  errorResponse,
  HttpError,
  requireAccess,
} from "@/modules/crm/server/auth";
import {
  readStudentScopeForUser,
  writeCrm,
} from "@/modules/crm/server/repository";
import {
  checkPhoto,
  removePhoto,
  uploadPhoto,
} from "@/modules/crm/server/photo-storage";
import { studentProjection } from "@/modules/crm/student-portal-model";
import { photoPath } from "@/modules/crm/student-photo";
import { prepareTransition } from "@/modules/crm/transition";
import type { StudentPhoto } from "@/types/domain";

type Scope = NonNullable<Awaited<ReturnType<typeof readStudentScopeForUser>>>;

/** Saves the student's own photo (or removes it) and returns their area. */
async function savePhoto(
  userId: string,
  studentId: string,
  first: Scope,
  photo: StudentPhoto | undefined,
) {
  let current = first;
  for (let attempt = 0; attempt < 3; attempt++) {
    const student = current.state.students.find((s) => s.id === studentId);
    if (!student) throw new HttpError(404, "Studente non disponibile.");
    const previous = student.photo;
    const next = prepareTransition(
      current.state,
      {
        ...current.state,
        students: current.state.students.map((s) => {
          if (s.id !== studentId) return s;
          const next = { ...s, photo };
          if (!photo) delete next.photo;
          return next;
        }),
      },
      { id: student.id, name: `${student.firstName} ${student.lastName}` },
    );
    try {
      const saved = await writeCrm(userId, current, next);
      if (previous && previous.path !== photo?.path)
        await removePhoto(previous.path).catch(() => {});
      return Response.json(
        studentProjection(saved.state, studentId, current.occupancy),
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (e) {
      if (e instanceof HttpError && e.status === 409 && attempt < 2) {
        const fresh = await readStudentScopeForUser(userId);
        if (fresh) current = fresh;
        continue;
      }
      throw e;
    }
  }
  throw new HttpError(409, "Dati aggiornati altrove. Riprova.");
}

async function studentAccess() {
  const { user, access, preloaded } = await requireAccess(
    false,
    readStudentScopeForUser,
  );
  if (access.role !== "student" || !preloaded)
    throw new HttpError(403, "La foto la cambia lo studente dalla sua area.");
  return { user, studentId: access.record_id, preloaded };
}

/** A student uploads their profile photo (a small JPEG made by the page). */
export async function POST(request: Request) {
  let uploaded: string | undefined;
  try {
    checkOrigin(request);
    const { user, studentId, preloaded } = await studentAccess();
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new HttpError(400, "Richiesta non valida.");
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Scegli una foto.");
    await checkPhoto(file);
    const path = photoPath(studentId, crypto.randomUUID());
    await uploadPhoto(path, file);
    uploaded = path;
    const response = await savePhoto(user.id, studentId, preloaded, {
      path,
      updatedAt: new Date().toISOString(),
    });
    uploaded = undefined;
    return response;
  } catch (e) {
    if (uploaded) await removePhoto(uploaded).catch(() => {});
    return errorResponse(e);
  }
}

/** Back to the initials. */
export async function DELETE(request: Request) {
  try {
    checkOrigin(request);
    const { user, studentId, preloaded } = await studentAccess();
    return await savePhoto(user.id, studentId, preloaded, undefined);
  } catch (e) {
    return errorResponse(e);
  }
}
