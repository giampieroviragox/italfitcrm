export interface WorkoutExercise {
  id: string;
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  notes: string;
  videoUrl?: string;
  /** Guided programs: the prescription for each level (variant, sets, reps, load, notes). */
  levels?: { base: string; advanced: string };
  /** Superset, circuit, EMOM or finisher this exercise belongs to, e.g. "Superset A · 4 giri". */
  group?: string;
  /** Lift the percentages refer to, with a factor for derived lifts (Front Squat = Back Squat × 0.8). */
  lift?: { name: string; factor?: number };
  /** Test exercise: the heaviest set with at least `rm` reps becomes the student's max. */
  test?: { rm: 1 | 3 | 5 };
}
export interface WorkoutProgram {
  goal: string;
  startsOn: string;
  endsOn: string;
  guidance: string;
  paceZones: { name: string; pace: string }[];
}
export interface WorkoutEntry {
  assignmentId: string;
  assignmentCreatedAt: string;
  sessionId: string;
  completed: boolean;
  notes: string;
  updatedAt: string;
  /** Day the session was actually done (Europe/Rome). */
  performedOn?: string;
  /** Perceived effort, 1–10. */
  rpe?: number;
  /** Sets actually done, per prescribed exercise. */
  exercises?: import("./workout-log.ts").ExerciseLog[];
}
export interface WorkoutSession {
  week?: number;
  day?: string;
  kind?: "strength" | "run";
  /** Optional sessions do not count toward progress. */
  optional?: boolean;
  /** Expected length, e.g. "60–75 min". */
  duration?: string;
  /** Instructions or the full warm up on plans saved before structured exercises. */
  preparation?: string;
  warmup?: Omit<WorkoutExercise, "test" | "levels" | "group" | "lift">[];
  cooldown?: string;
  guidance?: string;
  id: string;
  name: string;
  exercises: WorkoutExercise[];
}
export interface WorkoutPlan {
  id: string;
  title: string;
  description: string;
  status: "draft" | "published" | "archived";
  program?: WorkoutProgram;
  sessions: WorkoutSession[];
  /** Client a personalized plan belongs to. */
  studentId?: string;
  /** Guided program this plan is a version of. */
  guidedCategory?: import("./plan-cycles.ts").GuidedCategory;
  /** When the plan was last published. */
  publishedAt?: string;
  /** Guided programs: position of the four-week block (1, 2, …). */
  blockNumber?: number;
  /** Guided programs: legend, zones, rules and substitutions of the block. */
  intro?: string;
  /** Title and notes of each week (phase, objective). */
  weeks?: { week: number; title: string; guidance: string }[];
  /** How percentages turn into kg: the max with `rm` reps × factor (e.g. 3RM × 1.07 = 1RM). */
  loadBasis?: { rm: 1 | 3 | 5; factor: number };
}
export interface PlanAssignment {
  id: string;
  studentId: string;
  planId: string;
  /**
   * Set while the plan is archived: the student does not see it and it does
   * not count, but its workouts and notes stay for when it is restored.
   */
  archivedAt?: string;
  /** Month of the cycle start (accounting month). */
  month: string;
  /** Four-week cycle: start day and start + 27 days. Older records have only `month`. */
  startsOn?: string;
  endsOn?: string;
  /** Set when the plan is a guided program block. */
  guidedCategory?: import("./plan-cycles.ts").GuidedCategory;
  /** Guided programs: block number and level the student follows in this cycle. */
  blockNumber?: number;
  level?: import("./plan-cycles.ts").GuidedLevel;
  createdAt: string;
  /** Coach who follows this plan; defaults to the subscription coach. */
  coachId?: string;
  snapshot: {
    title: string;
    description: string;
    sessions: WorkoutSession[];
    program?: WorkoutProgram;
    intro?: string;
    weeks?: WorkoutPlan["weeks"];
    loadBasis?: WorkoutPlan["loadBasis"];
  };
}
export interface Lesson {
  settlement?: import("./lesson-wallet.ts").LessonSettlement;
  /** Staff only: how the lesson will be paid. Never sent to students. */
  billing?: import("./lesson-wallet.ts").LessonBilling;
  availability?: { adminId: string };
  id: string;
  title: string;
  startsAt: string;
  durationMinutes: number;
  capacity: number;
  coach: string;
  location: string;
  cancelled: boolean;
}
export interface LessonBooking {
  id: string;
  studentId: string;
  lessonId: string;
  createdAt: string;
  cancelled: boolean;
  /** On the waiting list since then; the booking is not active meanwhile. */
  waitingSince?: string;
}
