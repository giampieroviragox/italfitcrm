import type { LessonVenue } from "./lesson-wallet.ts";
import type { CrmStudent } from "./model.ts";

export const trainingVenues = { milano: "Milano", monza: "Monza" } as const;
export const studentVenuePropertyId = "sede-principale";

export function isTrainingVenue(value: unknown): value is LessonVenue {
  return value === "milano" || value === "monza";
}

export function studentMatchesTrainingVenue(
  student: CrmStudent,
  venue: LessonVenue,
) {
  return student.properties[studentVenuePropertyId] === trainingVenues[venue];
}
