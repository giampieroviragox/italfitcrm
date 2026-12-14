import { staffCommand, parsed } from "@/modules/crm/server/commands";
import { HttpError } from "@/modules/crm/server/errors";
import { todayRome } from "@/modules/crm/fitness-logic";
import {
  applyProgressCommand,
  progressCommand,
} from "@/modules/crm/progress-records";
import { seesStudent } from "@/modules/crm/permissions";

/** Staff record or remove a student's measurements and test results. */
export function POST(request: Request) {
  return staffCommand(request, (state, input, actorName, scope) => {
    if (typeof input.studentId !== "string")
      throw new HttpError(400, "Studente non valido.");
    if (!seesStudent(scope, input.studentId))
      throw new HttpError(403, "Non segui questo studente.");
    return applyProgressCommand(
      state,
      input.studentId,
      parsed(
        progressCommand.safeParse(input.command),
        "Controlla data e valori.",
      ),
      todayRome(),
      new Date(),
      actorName,
    );
  });
}
