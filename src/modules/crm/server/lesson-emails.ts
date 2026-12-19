import "server-only";
import { after } from "next/server";
import { lessonEmail, newBookings, openingEmail } from "../lesson-email";
import {
  lessonOpeningsOf,
  newOpenings,
  openingDelay,
  openingRecipients,
  weekSlots,
} from "../lesson-openings";
import { promoteWaiting, type Promotion } from "../lesson-waitlist";
import type { CrmState } from "../model";
import { emailConfiguration, emailStatus } from "./email-config";
import { HttpError } from "./errors";
import { ownerAccount } from "./owner";
import { readCrm, writeCrm } from "./repository";

interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Sent at this moment instead of now. */
  at?: string;
}
/** Sends one request to Resend; a failure is logged and never thrown. */
async function deliver(path: string, key: string, emails: Email[]) {
  const config = emailConfiguration();
  const body = emails.map(({ to, at, ...message }) => ({
    from: `Team Italfit <${config.from}>`,
    to: [to],
    ...message,
    ...(at ? { scheduled_at: at } : {}),
  }));
  try {
    const response = await fetch(`https://api.resend.com/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        // The same email never leaves twice, even if the write is retried.
        "Idempotency-Key": key,
      },
      body: JSON.stringify(path === "emails" ? body[0] : body),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!response.ok)
      console.error("Email delle lezioni non inviata", response.status);
    return response.ok;
  } catch (e) {
    console.error("Email delle lezioni non inviata", (e as Error).message);
    return false;
  }
}

/**
 * After the team enrolls students in a lesson, each one receives the
 * confirmation email. Sent after the response; a failure is only logged.
 */
export function scheduleLessonEmails(before: CrmState, saved: CrmState) {
  const items = newBookings(before, saved);
  if (!items.length || !emailStatus().enabled) return;
  const { appUrl } = emailConfiguration();
  after(async () => {
    for (const { booking, lesson, student } of items)
      await deliver("emails", `italfit-lesson/${booking.id}`, [
        {
          to: student.email,
          ...lessonEmail(student.firstName, lesson, appUrl),
        },
      ]);
  });
}

/**
 * The emails of a week just opened. They are handed over at once, each with
 * the moment its student's turn comes.
 */
export async function sendOpeningEmails(before: CrmState, saved: CrmState) {
  if (!emailStatus().enabled) return 0;
  const { appUrl } = emailConfiguration();
  let sent = 0;
  for (const opening of newOpenings(before, saved)) {
    const slots = weekSlots(saved, opening.week, opening.venue);
    const emails = openingRecipients(saved, opening.venue).map((s): Email => {
      const at =
        Date.parse(opening.opensAt) + openingDelay(s.bookingPriority) * 60_000;
      return {
        to: s.email,
        ...openingEmail(s.firstName, opening, slots, appUrl),
        ...(at > Date.now() + 30_000 ? { at: new Date(at).toISOString() } : {}),
      };
    });
    // Resend accepts up to 100 emails per request.
    for (let i = 0; i < emails.length; i += 100) {
      const part = emails.slice(i, i + 100);
      const key = `italfit-opening/${opening.week}/${opening.venue}/${i}`;
      if (await deliver("emails/batch", key, part)) sent += part.length;
    }
  }
  return sent;
}
export function scheduleOpeningEmails(before: CrmState, saved: CrmState) {
  if (lessonOpeningsOf(saved) !== lessonOpeningsOf(before))
    after(() => sendOpeningEmails(before, saved));
}

/** Free places go to who is waiting, who then receives the confirmation. */
async function fillFreePlaces() {
  const owner = await ownerAccount();
  let promoted: Promotion[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await readCrm(owner.userId);
    const next = promoteWaiting(current.state);
    if (!next.promoted.length) return;
    try {
      await writeCrm(owner.userId, current, next.state);
      promoted = next.promoted;
      break;
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 409)) throw e;
    }
  }
  if (!emailStatus().enabled) return;
  const { appUrl } = emailConfiguration();
  for (const { booking, waitingSince, lesson, student } of promoted)
    await deliver("emails", `italfit-waitlist/${booking.id}/${waitingSince}`, [
      {
        to: student.email,
        ...lessonEmail(student.firstName, lesson, appUrl, true),
      },
    ]);
}
/** After a place may have become free. Runs once the answer is sent. */
export function scheduleWaitlist() {
  after(async () => {
    try {
      await fillFreePlaces();
    } catch (e) {
      console.error("Lista d’attesa non aggiornata", (e as Error).message);
    }
  });
}
