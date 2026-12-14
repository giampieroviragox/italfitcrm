import { studentCommand, parsed } from "@/modules/crm/server/commands";
import { todayRome } from "@/modules/crm/fitness-logic";
import {
  applyProgressCommand,
  progressCommand,
} from "@/modules/crm/progress-records";

/** Students record and remove their own measurements and test results. */
export function POST(request: Request) {
  return studentCommand(
    request,
    (state, studentId, input) =>
      applyProgressCommand(
        state,
        studentId,
        parsed(
          progressCommand.safeParse(input.command),
          "Controlla data e valori.",
        ),
        todayRome(),
      ),
    { plans: false },
  );
}
