import { restoreRecord } from "@/modules/crm/archive-restore";
import type { ArchivedKind } from "@/modules/crm/archived-records";
import {
  requirePermission,
  requireStudent,
  seesPrivate,
  type Permission,
} from "@/modules/crm/permissions";
import { staffCommand } from "@/modules/crm/server/commands";
import { HttpError } from "@/modules/crm/server/errors";

/** Who may archive a record may also restore it. */
const needed: Partial<Record<ArchivedKind, Permission>> = {
  subscription: "coaching",
  lesson: "payments",
};

/** The team brings back something archived from a student's record. */
export function POST(request: Request) {
  return staffCommand(request, (state, input, _actor, scope) => {
    const { studentId, id } = input;
    if (typeof studentId !== "string" || typeof id !== "string")
      throw new HttpError(400, "Richiesta non valida.");
    const entry = state.students
      .find((s) => s.id === studentId)
      ?.archivedRecords?.find((r) => r.id === id);
    try {
      requireStudent(scope, studentId);
      const permission = entry && needed[entry.kind];
      if (permission) requirePermission(scope, permission);
      else if (!seesPrivate(scope, studentId))
        throw new Error("Non segui questo studente.");
    } catch (e) {
      throw new HttpError(403, (e as Error).message);
    }
    return restoreRecord(state, studentId, id);
  });
}
