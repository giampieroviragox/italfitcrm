import type { AdminMember, CrmState, CrmStudent } from "./model.ts";
import type { PlanAssignment } from "./fitness-model.ts";
import { seesStudent, staffScope } from "./permissions.ts";
import { publicStudentCoach, teamMemberCoach } from "./student-coach.ts";
import { photoSrc } from "./student-photo.ts";

/**
 * Chat between a student and the team that follows them (docs/chat.md).
 * Pure rules shared by the API routes and the tests; no network here.
 */
export const chatMaxLength = 4000;
/** Messages per page when opening a conversation or catching up. */
export const chatPageSize = 50;

export type ChatAuthorKind = "student" | "staff";
export type ChatPhotoSize = {
  width: number;
  height: number;
};
export interface ChatMessage {
  id: string;
  seq: number;
  clientId: string;
  authorKind: ChatAuthorKind;
  /** Student or team member record of the author. */
  authorRecord: string;
  /** Written by the account reading it. */
  mine: boolean;
  /** May be empty when the message is a photo without a caption. */
  body: string;
  createdAt: string;
  /** The first attachment, also present on messages sent before galleries. */
  photo?: ChatPhotoSize;
  /** All attachment sizes in display order, when there is more than one. */
  photos?: ChatPhotoSize[];
}

export function chatMessagePhotos(
  message: Pick<ChatMessage, "photo" | "photos">,
) {
  return message.photos?.length
    ? message.photos
    : message.photo
      ? [message.photo]
      : [];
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
    photo?: boolean;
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
  /** With a photo the text is an optional caption. */
  { optional = false }: { optional?: boolean } = {},
): { ok: true; body: string } | { ok: false; error: string } {
  if (optional && (value === undefined || value === null || value === ""))
    return { ok: true, body: "" };
  if (typeof value !== "string")
    return { ok: false, error: "Scrivi un messaggio." };
  const body = value
    .replace(/\r\n?/g, "\n")
    .replace(unsafe, "")
    // At most two empty lines in a row.
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
  if (!body && !optional) return { ok: false, error: "Scrivi un messaggio." };
  if (body.length > chatMaxLength)
    return {
      ok: false,
      error: `Il messaggio supera ${chatMaxLength.toLocaleString("it-IT")} caratteri.`,
    };
  return { ok: true, body };
}

/** Photos are resized in the browser to at most this side. */
export const chatPhotoMaxSide = 1600;
export const chatPhotoMaxBytes = 2 * 1024 * 1024;
export const chatPhotoMaxCount = 6;
/** Combined image bytes, leaving room for the multipart envelope. */
export const chatPhotoBatchMaxBytes = 4 * 1024 * 1024;
export const chatPhotoCountError = `Puoi allegare fino a ${chatPhotoMaxCount} foto per messaggio.`;
export const chatPhotoBatchSizeError =
  "Le foto insieme superano 4 MB. Rimuovi una foto e riprova.";

/**
 * Where a chat photo is stored: the conversation's folder, one file per
 * author and client ID. New uploads add an attempt ID and attachment index,
 * so a retry can clean up its own files without touching a saved message.
 */
export function chatPhotoPath(
  studentId: string,
  authorUserId: string,
  clientId: string,
  format: ChatPhotoFormat = "jpg",
  attachment?: { attempt: string; index: number },
) {
  const suffix = attachment ? `-${attachment.attempt}-${attachment.index}` : "";
  return `${studentId}/${authorUserId}-${clientId}${suffix}.${format}`;
}

/** Chat photos are WebP where the browser can write it, JPEG otherwise. */
export type ChatPhotoFormat = "jpg" | "webp";
export const chatPhotoTypes: Record<ChatPhotoFormat, string> = {
  jpg: "image/jpeg",
  webp: "image/webp",
};

/** The format, from the first bytes of the file; null for anything else. */
export function chatPhotoFormat(head: Uint8Array): ChatPhotoFormat | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpg";
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...head.subarray(from, to));
  if (head.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP")
    return "webp";
  return null;
}

/** Content type of a stored photo, from its file name. */
export const chatPhotoContentType = (path: string) =>
  path.endsWith(".webp") ? chatPhotoTypes.webp : chatPhotoTypes.jpg;

/** Width and height sent with a photo: whole pixels within the limits. */
export function chatPhotoSize(
  width: unknown,
  height: unknown,
): ChatPhotoSize | null {
  const w = Number(width);
  const h = Number(height);
  const ok = (n: number) => Number.isInteger(n) && n >= 1 && n <= 4096;
  return ok(w) && ok(h) ? { width: w, height: h } : null;
}

/** Omitted index is the legacy URL for the first attachment. */
export function chatPhotoIndex(value: string | null): number | null {
  if (value === null) return 0;
  if (!/^[0-9]$/.test(value)) return null;
  const index = Number(value);
  return index < chatPhotoMaxCount ? index : null;
}

/** One line for lists: the text, or "Foto" for a photo without caption. */
export function chatPreview(last: { body: string; photo?: boolean }) {
  const text = last.body.replace(/\s+/g, " ").trim();
  return last.photo ? (text ? `📷 ${text}` : "📷 Foto") : text;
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

/** Messages by number, without duplicates: a later copy replaces an earlier one. */
export function mergeChatMessages(
  current: ChatMessage[],
  incoming: ChatMessage[],
): ChatMessage[] {
  if (!incoming.length) return current;
  const bySeq = new Map(current.map((m) => [m.seq, m]));
  for (const m of incoming) bySeq.set(m.seq, m);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/**
 * How often an open conversation re-reads. With the doorbell connected a
 * slow safety net; without it, often enough to stay under five seconds.
 */
export const chatPollDelay = (live: boolean) => (live ? 60_000 : 4_000);

/** Name and photo shown next to a message. */
export interface ChatAuthor {
  name: string;
  avatarUrl?: string;
}
export const chatAuthorKey = (kind: ChatAuthorKind, record: string) =>
  `${kind}:${record}`;

/** A student sees one public coach identity for every team message. */
export function studentChatMessages(
  context: ChatContext,
  messages: ChatMessage[],
) {
  const coachRecord = "coach";
  const visible = messages.map((message) =>
    message.authorKind === "staff"
      ? { ...message, authorRecord: coachRecord }
      : message,
  );
  const authors = chatAuthors(
    context,
    visible.filter((message) => message.authorKind === "student"),
  );
  if (visible.some((message) => message.authorKind === "staff"))
    authors[chatAuthorKey("staff", coachRecord)] = publicStudentCoach(
      context.admins,
    );
  return { messages: visible, authors };
}

/**
 * Names and photos of the authors of these messages only: a student never
 * receives the whole team list, only who wrote in their conversation.
 */
export function chatAuthors(
  context: ChatContext,
  messages: Pick<ChatMessage, "authorKind" | "authorRecord">[],
): Record<string, ChatAuthor> {
  const state = contextState(context);
  const authors: Record<string, ChatAuthor> = {};
  for (const m of messages) {
    const key = chatAuthorKey(m.authorKind, m.authorRecord);
    if (authors[key]) continue;
    const s = context.student;
    // The student's photo is served by /api/foto with the same access rules
    // as the conversation: the student and the team that follows them.
    const avatarUrl = s && s.id === m.authorRecord ? photoSrc(s) : undefined;
    authors[key] =
      m.authorKind === "student"
        ? {
            name:
              s && s.id === m.authorRecord
                ? `${s.firstName} ${s.lastName}`.trim()
                : "Studente",
            ...(avatarUrl ? { avatarUrl } : {}),
          }
        : (teamMemberCoach(state, m.authorRecord) ?? { name: "Team Italfit" });
  }
  return authors;
}
