import type { AdminMember, CrmState, CrmStudent } from "./model.ts";
import type { PlanAssignment } from "./fitness-model.ts";
import { seesStudent, staffScope } from "./permissions.ts";

/**
 * Chat between a student and the team that follows them (docs/chat.md).
 * Pure rules shared by the API routes and the tests; no network here.
 */
export const chatMaxLength = 4000;
/** Messages per page when opening a conversation or catching up. */
export const chatPageSize = 50;

export type ChatAuthorKind = "student" | "staff";
export interface ChatMessage {
  id: string;
  seq: number;
  clientId: string;
  authorKind: ChatAuthorKind;
  /** Student or team member record of the author. */
  authorRecord: string;
  /** Written by the account reading it. */
  mine: boolean;
  body: string;
  createdAt: string;
}
export interface ChatReads {
  /** Read up to here by the account reading it. */
  mine: number;
  /** Read up to here by the student. */
  student: number;
  /** Read up to here by someone in the team. */
  team: number;
}
export interface ChatPage {
  lastSeq: number;
  messages: ChatMessage[];
  reads: ChatReads;
}
export interface ChatInboxEntry {
  studentId: string;
  lastSeq: number;
  lastMessageAt: string | null;
  readSeq: number;
  unread: number;
  last: {
    authorKind: ChatAuthorKind;
    authorRecord: string;
    mine: boolean;
    body: string;
  } | null;
}
/** Active account that may be rung for a conversation. */
export interface ChatAccount {
  userId: string;
  role: "owner" | "admin" | "student";
  recordId: string;
}
/** What the server reads to decide who sees one student. */
export interface ChatContext {
  student: CrmStudent | null;
  assignments: PlanAssignment[];
  admins: AdminMember[];
  accounts: ChatAccount[];
}

/** Doorbell on the private channel "inbox:<user id>". */
export const chatInboxTopic = (userId: string) => `inbox:${userId}`;
export type ChatRingEvent = "message" | "read";
export interface ChatRing {
  studentId: string;
  seq: number;
}
export function isChatRing(value: unknown): value is ChatRing {
  return Boolean(
    value &&
    typeof value === "object" &&
    "studentId" in value &&
    typeof value.studentId === "string" &&
    "seq" in value &&
    Number.isSafeInteger(value.seq),
  );
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isChatClientId = (value: unknown): value is string =>
  typeof value === "string" && uuidPattern.test(value);

// Control characters other than tab and newline; also bidi overrides, which
// can make a message read differently from what was written.
const unsafe = /[\u0000-\u0008\u000b-\u001f\u007f‪-‮⁦-⁩]/g;

/** The text as it will be saved, or an error message for the person. */
export function chatBody(
  value: unknown,
): { ok: true; body: string } | { ok: false; error: string } {
  if (typeof value !== "string")
    return { ok: false, error: "Scrivi un messaggio." };
  const body = value
    .replace(/\r\n?/g, "\n")
    .replace(unsafe, "")
    // At most two empty lines in a row.
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
  if (!body) return { ok: false, error: "Scrivi un messaggio." };
  if (body.length > chatMaxLength)
    return {
      ok: false,
      error: `Il messaggio supera ${chatMaxLength.toLocaleString("it-IT")} caratteri.`,
    };
  return { ok: true, body };
}

/** A cursor from the query string: a non-negative integer, or undefined. */
export function chatCursor(value: string | null): number | undefined {
  if (value === null || value === "") return undefined;
  if (!/^\d{1,15}$/.test(value)) throw new Error("Cursore non valido.");
  return Number(value);
}

/** Minimal state with one student, enough for `staffScope`. */
function contextState(context: ChatContext): CrmState {
  return {
    version: 1,
    students: context.student ? [context.student] : [],
    assignments: context.assignments,
    admins: context.admins,
    tiers: [],
    properties: [],
  };
}

/** Whether a team member may read and write the student's conversation. */
export function staffSeesChat(context: ChatContext, adminId: string) {
  if (!context.student) return false;
  if (!context.admins.some((a) => a.id === adminId)) return false;
  return seesStudent(
    staffScope(contextState(context), adminId),
    context.student.id,
  );
}

/**
 * Accounts that may see the conversation: the student's own account and the
 * team members who see the student in the CRM. Same rules as the CRM views,
 * computed on the server; the browser never decides who is rung.
 */
export function chatAudience(context: ChatContext): string[] {
  const student = context.student;
  if (!student || student.archived) return [];
  const users = new Set<string>();
  for (const account of context.accounts) {
    if (account.role === "student") {
      if (account.recordId === student.id && !student.accessDisabled)
        users.add(account.userId);
    } else if (staffSeesChat(context, account.recordId))
      users.add(account.userId);
  }
  return [...users].sort();
}
