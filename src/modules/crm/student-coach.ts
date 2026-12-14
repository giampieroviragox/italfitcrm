import { normalize, type CrmState } from "./model.ts";
export const defaultCoachName = "Giorgio Galbiati";
/** Used when the default coach has no photo on an admin record. */
export const defaultCoachAvatarUrl = "/coaches/giorgio-galbiati.jpg";

export function coachName(value: string) {
  const name = value.trim();
  return !name || normalize(name) === "giorgio" ? defaultCoachName : name;
}

export interface StudentCoach {
  name: string;
  avatarUrl?: string;
}
export function validCoachImage(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 2000) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}
export function isStudentCoach(value: unknown): value is StudentCoach {
  return Boolean(
    value &&
    typeof value === "object" &&
    "name" in value &&
    typeof value.name === "string" &&
    (!("avatarUrl" in value) || validCoachImage(value.avatarUrl)),
  );
}
/** Coach card for a team member, with the default photo for Giorgio. */
export function teamMemberCoach(
  state: CrmState,
  adminId: string,
): StudentCoach | undefined {
  const admin = state.admins.find((a) => a.id === adminId);
  if (!admin) return undefined;
  const name = coachName(admin.name);
  const avatarUrl = validCoachImage(admin.avatarUrl)
    ? admin.avatarUrl
    : normalize(name) === normalize(defaultCoachName)
      ? defaultCoachAvatarUrl
      : undefined;
  return { name, ...(avatarUrl ? { avatarUrl } : {}) };
}

export function publicStudentCoach(admins: CrmState["admins"]): StudentCoach {
  const matches = admins.filter(
    (a) => normalize(coachName(a.name)) === normalize(defaultCoachName),
  );
  const saved = matches.length === 1 ? matches[0]?.avatarUrl : undefined;
  return {
    name: defaultCoachName,
    avatarUrl: validCoachImage(saved) ? saved : defaultCoachAvatarUrl,
  };
}

/**
 * A team member renamed: students and lessons linked by name follow, so they
 * keep their coach, their agenda and their compensation.
 */
export function renameCoach(state: CrmState, before: string, after: string) {
  const from = normalize(coachName(before));
  const to = after.trim();
  if (!to || from === normalize(coachName(to))) return state;
  const same = (value: string) => normalize(coachName(value)) === from;
  return {
    ...state,
    students: state.students.map((s) =>
      s.coach && same(s.coach) ? { ...s, coach: to } : s,
    ),
    ...(state.lessons
      ? {
          lessons: state.lessons.map((l) =>
            l.coach && same(l.coach) ? { ...l, coach: to } : l,
          ),
        }
      : {}),
  };
}
