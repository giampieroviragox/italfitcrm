import "server-only";
import { newOpenings, openNextWeek } from "../lesson-openings";
import { HttpError } from "./errors";
import { sendOpeningEmails } from "./lesson-emails";
import { ownerAccount } from "./owner";
import { readCrm, writeCrm } from "./repository";

/** Opens next week when its time is near. Running it again changes nothing. */
export async function openWeek(now = new Date()) {
  const owner = await ownerAccount();
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readCrm(owner.userId);
    const next = openNextWeek(current.state, now);
    const opened = newOpenings(current.state, next).map((o) => o.venue);
    if (next === current.state) return { opened, emails: 0 };
    try {
      const saved = await writeCrm(owner.userId, current, next);
      return {
        opened,
        emails: await sendOpeningEmails(current.state, saved.state),
      };
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 409)) throw e;
    }
  }
  throw new Error("Il CRM è cambiato durante l’apertura.");
}
