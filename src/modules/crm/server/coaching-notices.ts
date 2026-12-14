import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { chatAudience } from "../chat";
import { coachingNotices } from "../coaching-notices";
import { todayRome } from "../fitness-logic";
import { postChatMessage, readChatContext } from "./chat-store";
import { readCrm } from "./repository";

/** A UUID derived from the notice key: the chat stores each one only once. */
export function noticeClientId(key: string) {
  const h = createHash("sha256").update(`coaching-notice:${key}`).digest("hex");
  const variant = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export interface NoticeRun {
  sent: number;
  already: number;
  skipped: { student: string; reason: string }[];
}

/**
 * Sends today's renewal and end-of-package messages in each client's chat,
 * signed by the coach of the subscription. Only clients with an account see
 * the chat, so the others are skipped; a message already sent is never
 * duplicated (same client id).
 */
export async function sendCoachingNotices(): Promise<NoticeRun> {
  const owner = await createAdminClient()
    .from("crm_access")
    .select("user_id")
    .eq("role", "owner")
    .eq("active", true)
    .limit(1)
    .single();
  if (owner.error || !owner.data)
    throw new Error("Nessun proprietario attivo.");
  const { state } = await readCrm(owner.data.user_id);
  const run: NoticeRun = { sent: 0, already: 0, skipped: [] };
  for (const notice of coachingNotices(state, todayRome())) {
    const name = `${notice.student.firstName} ${notice.student.lastName}`;
    const context = await readChatContext(notice.student.id);
    const student = context.accounts.find(
      (a) => a.role === "student" && a.recordId === notice.student.id,
    );
    if (!student) {
      run.skipped.push({ student: name, reason: "senza account" });
      continue;
    }
    const coach = context.accounts.find(
      (a) => a.role !== "student" && a.recordId === notice.coachId,
    );
    if (!coach) {
      run.skipped.push({ student: name, reason: "coach senza account" });
      continue;
    }
    try {
      const message = await postChatMessage({
        studentId: notice.student.id,
        author: {
          userId: coach.userId,
          kind: "staff",
          recordId: coach.recordId,
        },
        clientId: noticeClientId(notice.key),
        body: notice.body,
        recipients: chatAudience(context),
      });
      if (message.duplicate) run.already++;
      else run.sent++;
    } catch (e) {
      // E.g. the chat rate limit: the next daily run retries within the week.
      run.skipped.push({ student: name, reason: (e as Error).message });
    }
  }
  return run;
}
