import { studentCommand, parsed } from "@/modules/crm/server/commands";
import { todayRome } from "@/modules/crm/fitness-logic";
import { applyIntake, intakeCommand } from "@/modules/crm/intake";

/** Initial questionnaire: the student saves a draft or sends it. */
export function POST(request: Request) {
  return studentCommand(
    request,
    (state, studentId, input) =>
      applyIntake(
        state,
        studentId,
        parsed(
          intakeCommand.safeParse(input.command),
          "Controlla le risposte del questionario.",
        ),
        todayRome(),
      ),
    { maxLength: 80_000, plans: false },
  );
}
