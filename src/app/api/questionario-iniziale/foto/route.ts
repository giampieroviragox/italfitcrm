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
import { checkChatPhoto } from "@/modules/crm/server/chat-photo-storage";
import {
  removeIntakePhotos,
  uploadIntakePhoto,
} from "@/modules/crm/server/intake-photo-storage";
import { studentProjection } from "@/modules/crm/student-portal-model";
import { prepareTransition } from "@/modules/crm/transition";
import {
  maxIntakePhotos,
  type Intake,
  type IntakePhoto,
} from "@/modules/crm/intake";

type Scope = NonNullable<Awaited<ReturnType<typeof readStudentScopeForUser>>>;

async function studentAccess() {
  const { user, access, preloaded } = await requireAccess(
    false,
    readStudentScopeForUser,
  );
  if (access.role !== "student" || !preloaded)
    throw new HttpError(403, "Le foto le carica lo studente dalla sua area.");
  return { user, studentId: access.record_id, preloaded };
}

/**
 * Changes the photos of the student's questionnaire draft (starting one if
 * needed) and returns their area. Returns the paths that left the list.
 */
async function savePhotos(
  userId: string,
  studentId: string,
  first: Scope,
  change: (photos: IntakePhoto[]) => IntakePhoto[],
) {
  let current = first;
  for (let attempt = 0; attempt < 3; attempt++) {
    const student = current.state.students.find((s) => s.id === studentId);
    if (!student || student.archived || student.accessDisabled)
      throw new HttpError(404, "Studente non disponibile.");
    const before = student.intake;
    if (before?.status === "submitted")
      throw new HttpError(
        400,
        "Il questionario è già stato inviato: manda le nuove foto al coach in chat.",
      );
    const now = new Date().toISOString();
    const photos = change(before?.photos ?? []);
    if (photos.length > maxIntakePhotos)
      throw new HttpError(
        400,
        `Puoi caricare al massimo ${maxIntakePhotos} foto.`,
      );
    const intake: Intake = {
      status: "draft",
      answers: before?.answers ?? {},
      races: before?.races ?? [],
      photos,
      startedAt: before?.startedAt ?? now,
      updatedAt: now,
    };
    const next = prepareTransition(
      current.state,
      {
        ...current.state,
        students: current.state.students.map((s) =>
          s.id === studentId ? { ...s, intake } : s,
        ),
      },
      { id: student.id, name: `${student.firstName} ${student.lastName}` },
    );
    try {
      const saved = await writeCrm(userId, current, next);
      const gone = (before?.photos ?? [])
        .filter((p) => !photos.some((x) => x.id === p.id))
        .map((p) => p.path);
      await removeIntakePhotos(gone).catch(() => {});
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

const size = (value: FormDataEntryValue | null) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 4096)
    throw new HttpError(400, "Foto non valida.");
  return n;
};

/** Adds a photo (WebP or JPEG, prepared by the page) to the questionnaire. */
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
    const format = await checkChatPhoto(file);
    const photo: IntakePhoto = {
      id: crypto.randomUUID(),
      path: "",
      width: size(form.get("width")),
      height: size(form.get("height")),
      uploadedAt: new Date().toISOString(),
    };
    photo.path = `${studentId}/intake-${photo.id}.${format}`;
    const student = preloaded.state.students.find((s) => s.id === studentId);
    if ((student?.intake?.photos.length ?? 0) >= maxIntakePhotos)
      throw new HttpError(
        400,
        `Puoi caricare al massimo ${maxIntakePhotos} foto.`,
      );
    await uploadIntakePhoto(photo.path, file);
    uploaded = photo.path;
    const response = await savePhotos(user.id, studentId, preloaded, (list) => [
      ...list,
      photo,
    ]);
    uploaded = undefined;
    return response;
  } catch (e) {
    if (uploaded) await removeIntakePhotos([uploaded]).catch(() => {});
    return errorResponse(e);
  }
}

/** Removes one photo from the questionnaire draft. */
export async function DELETE(request: Request) {
  try {
    checkOrigin(request);
    const { user, studentId, preloaded } = await studentAccess();
    const id = new URL(request.url).searchParams.get("id") ?? "";
    return await savePhotos(user.id, studentId, preloaded, (list) => {
      if (!list.some((p) => p.id === id))
        throw new HttpError(404, "La foto non esiste più. Aggiorna la pagina.");
      return list.filter((p) => p.id !== id);
    });
  } catch (e) {
    return errorResponse(e);
  }
}
