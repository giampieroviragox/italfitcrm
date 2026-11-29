import { studentCommand, parsed } from "@/modules/crm/server/commands";
import { todayRome } from "@/modules/crm/fitness-logic";
import {
  birthDateCommand,
  setOwnBirthDate,
} from "@/modules/crm/student-birth-date";

/** Students set their own birth date from their profile. */
export function POST(request: Request) {
  return studentCommand(
    request,
    (state, studentId, input) =>
      setOwnBirthDate(
        state,
        studentId,
        parsed(
          birthDateCommand.safeParse(input.command),
          "Inserisci una data di nascita valida.",
        ).birthDate,
        todayRome(),
      ),
    { plans: false },
  );
}
