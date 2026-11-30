import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  ChatAuthorKind,
  ChatContext,
  ChatInboxEntry,
  ChatMessage,
  ChatPage,
  ChatPhotoSize,
} from "../chat";
import { HttpError } from "./errors";

/**
 * Chat persistence (supabase/migrations/20261130090000_italfit_chat.sql).
 * Every function runs with the service role after the route has verified
 * the session and the right to see the student.
 */

export async function readChatContext(studentId: string): Promise<ChatContext> {
  const { data, error } = await createAdminClient()
    .rpc("crm_chat_context", { p_student: studentId })
    .retry(false);
  const body = data as unknown as ChatContext | null;
  if (error || !body || !Array.isArray(body.accounts))
    throw new HttpError(503, "Impossibile caricare la chat. Riprova.");
  return body;
}

export async function readChatPage(
  studentId: string,
  userId: string,
  cursor: { after?: number; before?: number; limit: number },
): Promise<ChatPage> {
  const { data, error } = await createAdminClient()
    .rpc("crm_chat_page", {
      p_student: studentId,
      p_user: userId,
      p_after: cursor.after,
      p_before: cursor.before,
      p_limit: cursor.limit,
    })
    .retry(false);
  const body = data as unknown as ChatPage | null;
  if (error || !body || !Array.isArray(body.messages))
    throw new HttpError(503, "Impossibile caricare i messaggi. Riprova.");
  return body;
}

export async function readChatInbox(
  userId: string,
  studentIds: string[],
): Promise<ChatInboxEntry[]> {
  if (!studentIds.length) return [];
  const { data, error } = await createAdminClient()
    .rpc("crm_chat_inbox", { p_user: userId, p_students: studentIds })
    .retry(false);
  if (error || !Array.isArray(data))
    throw new HttpError(503, "Impossibile caricare le conversazioni. Riprova.");
  return data as unknown as ChatInboxEntry[];
}

export interface ChatPost {
  studentId: string;
  author: { userId: string; kind: ChatAuthorKind; recordId: string };
  clientId: string;
  body: string;
  recipients: string[];
  /** Already stored in the "chat-foto" bucket by the route. */
  photos?: (ChatPhotoSize & { path: string })[];
}
export async function postChatMessage(
  post: ChatPost,
): Promise<ChatMessage & { duplicate: boolean }> {
  const { data, error } = await createAdminClient()
    .rpc("crm_chat_post", {
      p_student: post.studentId,
      p_author: post.author.userId,
      p_kind: post.author.kind,
      p_record: post.author.recordId,
      p_client: post.clientId,
      p_body: post.body,
      p_recipients: post.recipients,
      ...(post.photos?.length
        ? post.photos.length === 1
          ? { p_photo: post.photos[0] }
          : { p_gallery: post.photos }
        : {}),
    })
    // The browser retries with the same client ID: never a duplicate.
    .retry(false);
  if (error?.code === "PGRST202" && (post.photos?.length ?? 0) > 1)
    throw new HttpError(
      409,
      "L’invio di più foto non è disponibile. Riprova tra poco.",
    );
  if (error) throw chatWriteError(error);
  return data as unknown as ChatMessage & { duplicate: boolean };
}

export async function markChatRead(input: {
  studentId: string;
  userId: string;
  kind: ChatAuthorKind;
  seq: number;
  recipients: string[];
}): Promise<number> {
  const { data, error } = await createAdminClient()
    .rpc("crm_chat_mark_read", {
      p_student: input.studentId,
      p_user: input.userId,
      p_kind: input.kind,
      p_seq: input.seq,
      p_recipients: input.recipients,
    })
    .retry(false);
  if (error) throw chatWriteError(error);
  return Number(data ?? 0);
}

function chatWriteError(error: { code: string; message: string }) {
  if (error.code === "PT429") return new HttpError(429, error.message);
  if (error.code === "PT400") return new HttpError(400, error.message);
  if (error.code === "23503")
    return new HttpError(404, "Studente non trovato.");
  if (error.code === "23514")
    return new HttpError(400, "Il messaggio non è valido.");
  console.error("Chat write failed", { code: error.code });
  return new HttpError(503, "Messaggio non inviato. Riprova.");
}
