import { z } from "zod";
import type { CrmState } from "./model.ts";
import { validDate } from "./model.ts";
import { birthDatePropertyId, hasBirthDate } from "./student-age.ts";

export const birthDateCommand = z.object({
  birthDate: z.string().max(10),
});

/** Earliest birth date a student can enter. */
export const minBirthDate = "1920-01-01";

/**
 * A student sets (or clears, with "") their own birth date, stored in the
 * "Data di nascita" property the CRM computes ages from.
 */
export function setOwnBirthDate(
  state: CrmState,
  studentId: string,
  birthDate: string,
  today: string,
): CrmState {
  if (!hasBirthDate(state.properties))
    throw new Error("La data di nascita non è attiva nel CRM.");
  if (
    birthDate &&
    (!validDate(birthDate) || birthDate < minBirthDate || birthDate > today)
  )
    throw new Error("Inserisci una data di nascita valida.");
  return {
    ...state,
    students: state.students.map((s) => {
      if (s.id !== studentId) return s;
      const properties = { ...s.properties };
      if (birthDate) properties[birthDatePropertyId] = birthDate;
      else delete properties[birthDatePropertyId];
      return { ...s, properties };
    }),
  };
}
