import { staffCommand, parsed } from "@/modules/crm/server/commands";
import { HttpError } from "@/modules/crm/server/errors";
import { scheduleOpeningEmails } from "@/modules/crm/server/lesson-emails";
import {
  applyOpeningsCommand,
  openingsCommand,
} from "@/modules/crm/lesson-openings";
import { requireStudent } from "@/modules/crm/permissions";

/** Weekly opening of the group lessons: settings, priorities and opening now. */
export function POST(request: Request) {
  return staffCommand(
    request,
    (state, input, _actor, scope) => {
      const command = parsed(
        openingsCommand.safeParse(input.command),
        "Controlla i dati delle iscrizioni.",
      );
      if (command.action === "priority")
        try {
          requireStudent(scope, command.studentId);
        } catch (e) {
          throw new HttpError(403, (e as Error).message);
        }
      return applyOpeningsCommand(state, command);
    },
    { permission: "lessons", onSaved: scheduleOpeningEmails },
  );
}
