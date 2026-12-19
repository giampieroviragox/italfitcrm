import "server-only";
import { countFinishedLessons } from "../lesson-accrual";
import { prepareTransition } from "../transition";
import { HttpError } from "./errors";
import { ownerAccount } from "./owner";
import { readCrm, writeCrm } from "./repository";

/**
 * Counts the lessons that are over and not counted yet. Running it again
 * changes nothing; if someone saves in between, it starts from a fresh read.
 */
export async function countLessons(now = new Date()) {
  const owner = await ownerAccount();
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readCrm(owner.userId);
    const { state, counted, skipped } = countFinishedLessons(
      current.state,
      now,
    );
    const run = { counted: counted.length, toConfirm: skipped.length };
    if (!counted.length) return run;
    const next = prepareTransition(current.state, state, {
      id: owner.recordId,
      name: "Conteggio automatico",
    });
    try {
      await writeCrm(owner.userId, current, next);
      return run;
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 409)) throw e;
    }
  }
  throw new Error("Il CRM è cambiato durante il conteggio.");
}
